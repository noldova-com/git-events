/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */


import { createHash } from "node:crypto";

export class ReadableRepositories {
  public readonly user: string;
  public readonly ids: ReadonlySet<string>;
  public readonly installations: ReadonlySet<string>;

  public constructor(user: string, ids: ReadonlySet<string>, installations: ReadonlySet<string>) {
    this.user = user;
    this.ids = ids;
    this.installations = installations;
  }

  public get size(): number {
    return this.ids.size + this.installations.size;
  }

  public fingerprint(): string {
    return createHash("sha256").update(JSON.stringify([this.user, [...this.installations].sort(), [...this.ids].sort()])).digest("hex");
  }
}
