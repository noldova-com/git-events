/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { createHmac, timingSafeEqual } from "node:crypto";
import "@noldova/context.core";
import { JsonReader } from "@noldova/context.json";

import { AccessChange } from "../notices/access-change.ts";
import { HostNotice } from "../notices/host-notice.ts";
import { NoticeKind } from "../notices/notice-kind.ts";
import { Resources } from "../resources.ts";

export class GitHubDeliveries {
  private static readonly SIGNATURE: RegExp = /^sha256=[0-9a-f]{64}$/iu;

  private readonly secrets: readonly Buffer[];
  private readonly server: string;

  public constructor(secrets: readonly Buffer[], server: string = Resources.githubServer) {
    this.secrets = secrets;
    this.server = server;
  }

  public static isSignature(signature: string | undefined): signature is string {
    return !Object.isUndefined(signature) && GitHubDeliveries.SIGNATURE.test(signature);
  }

  public verify(signature: string, body: Buffer): string | null {
    if (!GitHubDeliveries.isSignature(signature))
      return null;
    const given = Buffer.from(signature.slice(Resources.signaturePrefix.length), "hex");
    const isSigned = this.secrets.some(t => timingSafeEqual(given, createHmac("sha256", t).update(body).digest()));
    return isSigned ? given.toString("hex") : null;
  }

  public read(event: string | undefined, body: Buffer): HostNotice | AccessChange | null {
    const payload = JsonReader.parse(body.toString("utf8"));
    switch (event) {
      case Resources.repositoryEvent:
        return Resources.lostRepositoryActions.includes(payload.readString(Resources.actionField))
          ? AccessChange.ofRepository(this.server, GitHubDeliveries.idOf(payload, Resources.repositoryField)) : null;
      case Resources.installationEvent:
      case Resources.installationRepositoriesEvent:
        return Resources.lostInstallationActions.includes(payload.readString(Resources.actionField))
          ? AccessChange.ofInstallation(this.server, GitHubDeliveries.idOf(payload, Resources.installationField)) : null;
      case Resources.authorizationEvent:
        return payload.readString(Resources.actionField) === Resources.revokedAction
          ? AccessChange.ofUser(this.server, GitHubDeliveries.idOf(payload, Resources.senderField)) : null;
      default:
        return this.notice(event, payload);
    }
  }

  private static onlyPullRequest(repository: string, run: JsonReader): number | null {
    const pullRequests = run.hasField(Resources.pullRequestsField) ? run.readObjectArray(Resources.pullRequestsField)
      .filter(t => GitHubDeliveries.baseOf(t) === repository) : [];
    const first = pullRequests[0];
    return Object.isUndefined(first) || pullRequests.length > 1 ? null : first.readInteger(Resources.numberField);
  }

  private static baseOf(pullRequest: JsonReader): string {
    return GitHubDeliveries.idOf(pullRequest.readObject(Resources.baseField), Resources.repoField);
  }

  private static idOf(payload: JsonReader, field: string): string {
    return String(payload.readObject(field).readInteger(Resources.idField));
  }

  private notice(event: string | undefined, payload: JsonReader): HostNotice | null {
    if (!payload.hasField(Resources.repositoryField))
      return null;
    const repository = GitHubDeliveries.idOf(payload, Resources.repositoryField);
    switch (event) {
      case Resources.pullRequestEvent:
        return this.pullRequest(repository, NoticeKind.PullRequest, payload.readObject(Resources.pullRequestField));
      case Resources.pullRequestReviewEvent:
        return this.pullRequest(repository, NoticeKind.Reviews, payload.readObject(Resources.pullRequestField));
      case Resources.checkRunEvent:
        return this.checks(repository, payload.readObject(Resources.checkRunField));
      case Resources.checkSuiteEvent:
        return this.checks(repository, payload.readObject(Resources.checkSuiteField));
      case Resources.statusEvent:
        return new HostNotice(this.server, repository, NoticeKind.Checks, null, payload.readString(Resources.shaField));
      case Resources.workflowRunEvent: {
        const run = payload.readObject(Resources.workflowRunField);
        return new HostNotice(this.server, repository, NoticeKind.Run, GitHubDeliveries.onlyPullRequest(repository, run), run.readString(Resources.headShaField),
          String(run.readInteger(Resources.idField)));
      }
      case Resources.issuesEvent:
        return Resources.issueStateActions.includes(payload.readString(Resources.actionField))
          ? new HostNotice(this.server, repository, NoticeKind.Issue, null, null, null, payload.readObject(Resources.issueField).readInteger(Resources.numberField)) : null;
      default:
        return null;
    }
  }

  private pullRequest(repository: string, kind: NoticeKind, pullRequest: JsonReader): HostNotice {
    return new HostNotice(this.server, repository, kind, pullRequest.readInteger(Resources.numberField),
      pullRequest.readObject(Resources.headField).readString(Resources.shaField));
  }

  private checks(repository: string, run: JsonReader): HostNotice {
    return new HostNotice(this.server, repository, NoticeKind.Checks, GitHubDeliveries.onlyPullRequest(repository, run), run.readString(Resources.headShaField));
  }
}
