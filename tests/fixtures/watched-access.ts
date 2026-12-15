/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { ReadableRepositories } from "../../src/access/readable-repositories.ts";
import type { IRepositoryAccess } from "../../src/interfaces/i-repository-access.ts";

export class WatchedAccess implements IRepositoryAccess {
  private readonly access: IRepositoryAccess;
  private readonly end: PromiseWithResolvers<void> = Promise.withResolvers<void>();

  public constructor(access: IRepositoryAccess) {
    this.access = access;
  }

  public get server(): string {
    return this.access.server;
  }

  public get ended(): Promise<void> {
    return this.end.promise;
  }

  public async readableAsync(token: string, signal: AbortSignal): Promise<ReadableRepositories> {
    try {
      return await this.access.readableAsync(token, signal);
    }
    finally {
      this.end.resolve();
    }
  }
}
