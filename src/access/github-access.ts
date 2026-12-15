/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { JsonReader } from "@noldova/context.json";

import { AccessFailedException } from "../exceptions/access-failed.exception.ts";
import { AccessForbiddenException } from "../exceptions/access-forbidden.exception.ts";
import { AccessRefusedException } from "../exceptions/access-refused.exception.ts";
import { TooManyRepositoriesException } from "../exceptions/too-many-repositories.exception.ts";
import type { IRepositoryAccess } from "../interfaces/i-repository-access.ts";
import { Resources } from "../resources.ts";
import { ReadableRepositories } from "./readable-repositories.ts";

export class GitHubAccess implements IRepositoryAccess {
  public readonly server: string;
  private readonly api: string;
  private readonly appId: string;
  private readonly maximum: number;

  public constructor(appId: string, server: string = Resources.githubServer, api: string = Resources.githubApi,
    maximum: number = Resources.maximumReadable) {
    this.appId = appId;
    this.server = server;
    this.api = api;
    this.maximum = maximum;
  }

  public async readableAsync(token: string, signal: AbortSignal): Promise<ReadableRepositories> {
    const user = GitHubAccess.idOf(JsonReader.parse(await this.readAsync(`${this.api}/user`, token, signal)), Resources.idField);
    const installations = await this.installationsAsync(token, signal);
    return new ReadableRepositories(user, await this.idsAsync(installations, token, signal), installations);
  }

  private static idOf(item: JsonReader, field: string): string {
    return String(item.readInteger(field));
  }

  private static isSuspended(installation: JsonReader): boolean {
    return installation.hasField(Resources.suspendedAtField) && !Object.isNull(installation.readNullableString(Resources.suspendedAtField));
  }

  private static isLimited(response: Response, body: string): boolean {
    return response.headers.has(Resources.retryAfterHeader) || response.headers.get(Resources.remainingHeader) === "0"
      || body.toLowerCase().includes(Resources.rateLimitWords);
  }

  private static async bodyAsync(response: Response): Promise<string> {
    const chunks: Uint8Array[] = [];
    let length = 0;
    try {
      for await (const chunk of GitHubAccess.streamOf(response)) {
        length += chunk.length;
        if (length > Resources.maximumAnswer)
          break;
        chunks.push(chunk);
      }
    }
    catch {
      throw new AccessFailedException(Resources.accessFailed);
    }
    if (length > Resources.maximumAnswer)
      throw new AccessFailedException(Resources.accessFailed);
    return Buffer.concat(chunks).toString("utf8");
  }

  private static streamOf(response: Response): ReadableStream<Uint8Array> {
    return response.body ?? new Blob().stream();
  }

  private async installationsAsync(token: string, signal: AbortSignal): Promise<ReadonlySet<string>> {
    const installations = new Set<string>();
    for await (const installation of this.pagesAsync("/user/installations", Resources.installationsField, token, signal))
      if (GitHubAccess.idOf(installation, Resources.appIdField) === this.appId && !GitHubAccess.isSuspended(installation))
        installations.add(GitHubAccess.idOf(installation, Resources.idField));
    return installations;
  }

  private async idsAsync(installations: ReadonlySet<string>, token: string, signal: AbortSignal): Promise<ReadonlySet<string>> {
    const readable = new Set<string>();
    for (const installation of installations)
      for (const id of await this.installationIdsAsync(installation, this.maximum - readable.size, token, signal))
        readable.add(id);
    return readable;
  }

  private async installationIdsAsync(installation: string, maximum: number, token: string, signal: AbortSignal): Promise<readonly string[]> {
    const ids: string[] = [];
    try {
      for await (const repository of this.pagesAsync(`/user/installations/${installation}/repositories`, Resources.repositoriesField, token, signal)) {
        if (ids.length === maximum)
          throw new TooManyRepositoriesException(Resources.tooManyRepositories);
        ids.push(GitHubAccess.idOf(repository, Resources.idField));
      }
    }
    catch (error) {
      if (!(error instanceof AccessForbiddenException))
        throw error;
      return [];
    }
    return ids;
  }

  private async *pagesAsync(path: string, field: string, token: string, signal: AbortSignal): AsyncGenerator<JsonReader> {
    for (let page = 1; page <= Resources.maximumPages; page++) {
      const items = JsonReader.parse(await this.readAsync(`${this.api}${path}?per_page=${Resources.pageSize}&page=${page}`, token, signal)).readObjectArray(field);
      yield* items;
      if (items.length < Resources.pageSize)
        return;
    }
    throw new TooManyRepositoriesException(Resources.tooManyRepositories);
  }

  private async readAsync(address: string, token: string, signal: AbortSignal): Promise<string> {
    const response = await this.fetchAsync(address, token, signal);
    if (response.status === 401) {
      await GitHubAccess.streamOf(response).cancel();
      throw new AccessRefusedException(Resources.accessRefused);
    }
    const body = await GitHubAccess.bodyAsync(response);
    if ((response.status === 403 || response.status === 404) && !GitHubAccess.isLimited(response, body))
      throw new AccessForbiddenException(Resources.accessFailed);
    if (!response.ok)
      throw new AccessFailedException(Resources.accessFailed);
    return body;
  }

  private async fetchAsync(address: string, token: string, signal: AbortSignal): Promise<Response> {
    try {
      return await fetch(address, { signal, redirect: "error", headers: { authorization: `Bearer ${token}`, accept: "application/vnd.github+json",
        "x-github-api-version": "2022-11-28", "user-agent": "noldova-git-events" } });
    }
    catch {
      throw new AccessFailedException(Resources.accessFailed);
    }
  }
}
