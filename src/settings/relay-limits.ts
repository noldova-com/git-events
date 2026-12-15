/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Resources } from "../resources.ts";

export class RelayLimits {
  public readonly authenticationTimeout: number;
  public readonly pingInterval: number;
  public readonly accessTimeout: number;
  public readonly connectionTime: number;
  public readonly bodyTime: number;
  public readonly reportTime: number;
  public readonly maximumSubscriptions: number;
  public readonly maximumMessages: number;
  public readonly maximumConnections: number;
  public readonly maximumStrangers: number;
  public readonly maximumPerAddress: number;
  public readonly maximumStrangersPerAddress: number;
  public readonly maximumPerUser: number;
  public readonly maximumChecks: number;
  public readonly maximumChecksPerAddress: number;
  public readonly maximumHeldIds: number;
  public readonly maximumRequests: number;

  public constructor(values: Partial<RelayLimits> = {}) {
    this.authenticationTimeout = values.authenticationTimeout ?? Resources.authenticationTimeout;
    this.pingInterval = values.pingInterval ?? Resources.pingInterval;
    this.accessTimeout = values.accessTimeout ?? Resources.accessTimeout;
    this.connectionTime = values.connectionTime ?? Resources.connectionTime;
    this.bodyTime = values.bodyTime ?? Resources.bodyTime;
    this.reportTime = values.reportTime ?? Resources.reportTime;
    this.maximumSubscriptions = values.maximumSubscriptions ?? Resources.maximumSubscriptions;
    this.maximumMessages = values.maximumMessages ?? Resources.maximumMessages;
    this.maximumConnections = values.maximumConnections ?? Resources.maximumConnections;
    this.maximumStrangers = values.maximumStrangers ?? Resources.maximumStrangers;
    this.maximumPerAddress = values.maximumPerAddress ?? Resources.maximumPerAddress;
    this.maximumStrangersPerAddress = values.maximumStrangersPerAddress ?? Resources.maximumStrangersPerAddress;
    this.maximumPerUser = values.maximumPerUser ?? Resources.maximumPerUser;
    this.maximumChecks = values.maximumChecks ?? Resources.maximumChecks;
    this.maximumChecksPerAddress = values.maximumChecksPerAddress ?? Resources.maximumChecksPerAddress;
    this.maximumHeldIds = values.maximumHeldIds ?? Resources.maximumHeldIds;
    this.maximumRequests = values.maximumRequests ?? Resources.maximumRequests;
  }
}
