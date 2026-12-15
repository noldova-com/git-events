/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { JsonObject } from "@noldova/context.json";

import { Resources } from "../resources.ts";
import type { NoticeKind } from "./notice-kind.ts";

export class HostNotice {
  public readonly server: string;
  public readonly repository: string;
  public readonly kind: NoticeKind;
  public readonly pullRequest: number | null;
  public readonly commit: string | null;
  public readonly run: string | null;
  public readonly issue: number | null;

  public constructor(server: string, repository: string, kind: NoticeKind, pullRequest: number | null, commit: string | null, run: string | null = null,
    issue: number | null = null) {
    this.server = server;
    this.repository = repository;
    this.kind = kind;
    this.pullRequest = pullRequest;
    this.commit = commit;
    this.run = run;
    this.issue = issue;
  }

  public toJson(): JsonObject {
    return { v: Resources.protocolVersion, server: this.server, repository: this.repository, kind: this.kind, pullRequest: this.pullRequest,
      commit: this.commit, run: this.run, issue: this.issue };
  }
}
