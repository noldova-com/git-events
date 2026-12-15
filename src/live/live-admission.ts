/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { ReadableRepositories } from "../access/readable-repositories.ts";
import type { IClock } from "../interfaces/i-clock.ts";
import type { RelayLimits } from "../settings/relay-limits.ts";
import { Shares } from "../settings/shares.ts";
import type { LiveCheck } from "./live-check.ts";
import type { LiveGrant } from "./live-grant.ts";
import { LiveGrants } from "./live-grants.ts";
import { LiveRefusal } from "./live-refusal.ts";

export class LiveAdmission {
  private static readonly ALL: string = "all";

  private readonly grants: LiveGrants;
  private readonly connections: Shares;
  private readonly strangers: Shares;
  private readonly checks: Shares;
  private readonly byAddress: Shares;
  private readonly strangersByAddress: Shares;
  private readonly checksByAddress: Shares;
  private readonly people: Shares;

  public constructor(limits: RelayLimits, clock: IClock) {
    this.grants = new LiveGrants(limits.maximumHeldIds, clock);
    this.connections = new Shares(limits.maximumConnections);
    this.strangers = new Shares(limits.maximumStrangers);
    this.checks = new Shares(limits.maximumChecks);
    this.byAddress = new Shares(limits.maximumPerAddress);
    this.strangersByAddress = new Shares(limits.maximumStrangersPerAddress);
    this.checksByAddress = new Shares(limits.maximumChecksPerAddress);
    this.people = new Shares(limits.maximumPerUser);
  }

  public get heldIds(): number {
    return this.grants.heldIds;
  }

  public enter(address: string): boolean {
    if (!LiveAdmission.takeBoth(this.connections, this.byAddress, address))
      return false;
    if (LiveAdmission.takeBoth(this.strangers, this.strangersByAddress, address))
      return true;
    LiveAdmission.releaseBoth(this.connections, this.byAddress, address);
    return false;
  }

  public settle(address: string): void {
    LiveAdmission.releaseBoth(this.strangers, this.strangersByAddress, address);
  }

  public leave(address: string): void {
    LiveAdmission.releaseBoth(this.connections, this.byAddress, address);
  }

  public startCheck(address: string, server: string, token: string): LiveCheck | null {
    if (!LiveAdmission.takeBoth(this.checks, this.checksByAddress, address))
      return null;
    return this.grants.start(address, server, token);
  }

  public endCheck(check: LiveCheck): void {
    LiveAdmission.releaseBoth(this.checks, this.checksByAddress, check.address);
    this.grants.end(check);
  }

  public isRefused(server: string, token: string): boolean {
    return this.grants.isRefused(server, token);
  }

  public refuse(check: LiveCheck): void {
    this.grants.refuse(check);
  }

  public join(check: LiveCheck, server: string, readable: ReadableRepositories, close: () => void): LiveGrant | LiveRefusal {
    const person = `${server} ${readable.user}`;
    const grant = this.grants.take(check, person, readable, close);
    if (grant instanceof LiveRefusal || this.people.take(person))
      return grant;
    this.grants.giveBack(grant);
    return LiveRefusal.noRoom;
  }

  public part(grant: LiveGrant): void {
    this.people.release(grant.reader.person);
    this.grants.giveBack(grant);
  }

  private static takeBoth(total: Shares, byAddress: Shares, address: string): boolean {
    if (!total.take(LiveAdmission.ALL))
      return false;
    if (byAddress.take(address))
      return true;
    total.release(LiveAdmission.ALL);
    return false;
  }

  private static releaseBoth(total: Shares, byAddress: Shares, address: string): void {
    total.release(LiveAdmission.ALL);
    byAddress.release(address);
  }
}
