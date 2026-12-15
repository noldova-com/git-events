/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ReadableRepositories } from "../../src/access/readable-repositories.ts";
import type { IRepositoryAccess } from "../../src/interfaces/i-repository-access.ts";

export class FixedAccess implements IRepositoryAccess {
  public readonly server: string;
  public readonly tokens: string[] = [];
  public answer: ReadonlySet<string> | Promise<ReadonlySet<string>> | Error;
  private readonly user: string;
  private readonly installations: ReadonlySet<string>;

  public constructor(server: string, answer: ReadonlySet<string> | Promise<ReadonlySet<string>> | Error, user: string = "7",
    installations: ReadonlySet<string> = new Set(["50"])) {
    this.server = server;
    this.answer = answer;
    this.user = user;
    this.installations = installations;
  }

  public async readableAsync(token: string, _signal: AbortSignal): Promise<ReadableRepositories> {
    this.tokens.push(token);
    if (this.answer instanceof Error)
      throw this.answer;
    return new ReadableRepositories(this.user, await this.answer, this.installations);
  }
}
