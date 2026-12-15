/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { createHash } from "node:crypto";
import "@noldova/context.core";

import type { ReadableRepositories } from "../access/readable-repositories.ts";
import type { IClock } from "../interfaces/i-clock.ts";
import { Resources } from "../resources.ts";
import { SeenMemory } from "../settings/seen-memory.ts";
import { LiveCheck } from "./live-check.ts";
import { LiveGrant } from "./live-grant.ts";
import { LiveReader } from "./live-reader.ts";
import { LiveRefusal } from "./live-refusal.ts";

export class LiveGrants {
  private readonly maximumIds: number;
  private readonly refused: SeenMemory;
  private readonly readers: Map<string, LiveReader> = new Map<string, LiveReader>();
  private readonly running: Set<LiveCheck> = new Set<LiveCheck>();
  private held: number = 0;

  public constructor(maximumIds: number, clock: IClock) {
    this.maximumIds = maximumIds;
    this.refused = new SeenMemory(Resources.refusedMemory, Resources.maximumRefused, clock);
  }

  public get heldIds(): number {
    return this.held;
  }

  public isRefused(server: string, token: string): boolean {
    return this.refused.knows(LiveGrants.keyOf(server, token));
  }

  public start(address: string, server: string, token: string): LiveCheck {
    const check = new LiveCheck(address, LiveGrants.keyOf(server, token));
    this.running.add(check);
    return check;
  }

  public end(check: LiveCheck): void {
    if (!check.isSettled)
      this.settle(check, null);
    this.running.delete(check);
  }

  public refuse(check: LiveCheck): void {
    this.refused.remember(check.key);
  }

  public take(check: LiveCheck, person: string, readable: ReadableRepositories, close: () => void): LiveGrant | LiveRefusal {
    const isInstalled = readable.installations.size > 0;
    const fingerprint = readable.fingerprint();
    this.settle(check, isInstalled ? fingerprint : null);
    if (!isInstalled)
      return LiveRefusal.notInstalled;
    if (check.isOvertaken)
      return LiveRefusal.overtaken;
    const known = this.readers.get(check.key);
    if (Object.isUndefined(known) && this.held + readable.size > this.maximumIds)
      return LiveRefusal.noRoom;
    const reader = known ?? this.hold(new LiveReader(check.key, person, readable, fingerprint));
    const grant = new LiveGrant(reader, close);
    reader.grants.add(grant);
    return grant;
  }

  public giveBack(grant: LiveGrant): void {
    const { reader } = grant;
    reader.grants.delete(grant);
    if (!reader.isEnded && reader.grants.size === 0)
      this.drop(reader);
  }

  private settle(check: LiveCheck, fingerprint: string | null): void {
    check.isSettled = true;
    for (const other of this.running)
      if (other !== check && other.key === check.key)
        other.isOvertaken = true;
    const known = this.readers.get(check.key);
    if (Object.isUndefined(known) || known.fingerprint === fingerprint)
      return;
    this.drop(known);
    for (const grant of known.grants)
      grant.close();
  }

  private hold(reader: LiveReader): LiveReader {
    this.readers.set(reader.key, reader);
    this.held += reader.readable.size;
    return reader;
  }

  private drop(reader: LiveReader): void {
    reader.isEnded = true;
    this.readers.delete(reader.key);
    this.held -= reader.readable.size;
  }

  private static keyOf(server: string, token: string): string {
    return `${server} ${createHash("sha256").update(token).digest("hex")}`;
  }
}
