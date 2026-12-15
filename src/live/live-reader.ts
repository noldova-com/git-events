/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { ReadableRepositories } from "../access/readable-repositories.ts";
import type { LiveGrant } from "./live-grant.ts";

export class LiveReader {
  public readonly key: string;
  public readonly person: string;
  public readonly readable: ReadableRepositories;
  public readonly fingerprint: string;
  public readonly grants: Set<LiveGrant> = new Set<LiveGrant>();
  public isEnded: boolean = false;

  public constructor(key: string, person: string, readable: ReadableRepositories, fingerprint: string) {
    this.key = key;
    this.person = person;
    this.readable = readable;
    this.fingerprint = fingerprint;
  }
}
