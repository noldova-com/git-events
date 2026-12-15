/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { JsonException, JsonReader } from "@noldova/context.json";

import { AccessRefusedException } from "../exceptions/access-refused.exception.ts";
import { TooManyRepositoriesException } from "../exceptions/too-many-repositories.exception.ts";
import type { INoticeListener } from "../interfaces/i-notice-listener.ts";
import type { IRepositoryAccess } from "../interfaces/i-repository-access.ts";
import type { IWebSocket } from "../interfaces/i-web-socket.ts";
import type { IWebSocketHandler } from "../interfaces/i-web-socket-handler.ts";
import type { AccessChange } from "../notices/access-change.ts";
import type { HostNotice } from "../notices/host-notice.ts";
import type { NoticeBus } from "../notices/notice-bus.ts";
import { Resources } from "../resources.ts";
import type { RelayLimits } from "../settings/relay-limits.ts";
import type { LiveAdmission } from "./live-admission.ts";
import type { LiveCheck } from "./live-check.ts";
import type { LiveGrant } from "./live-grant.ts";
import { LiveRefusal } from "./live-refusal.ts";

export class LiveSession implements IWebSocketHandler, INoticeListener {
  private static readonly TOKEN: RegExp = /^[\x21-\x7e]+$/u;

  private readonly socket: IWebSocket;
  private readonly bus: NoticeBus;
  private readonly accesses: ReadonlyMap<string, IRepositoryAccess>;
  private readonly limits: RelayLimits;
  private readonly admission: LiveAdmission;
  private readonly address: string;
  private readonly ending: AbortController = new AbortController();
  private readonly grants: Map<string, LiveGrant> = new Map<string, LiveGrant>();
  private readonly checking: Set<string> = new Set<string>();
  private readonly subscribed: Map<string, Set<string>> = new Map<string, Set<string>>();
  private missed: AccessChange[] = [];
  private subscriptions: number = 0;
  private messages: number = 0;
  private authenticationTimer: NodeJS.Timeout | undefined;
  private connectionTimer: NodeJS.Timeout | undefined;
  private pingTimer: NodeJS.Timeout | undefined;

  public constructor(socket: IWebSocket, bus: NoticeBus, accesses: ReadonlyMap<string, IRepositoryAccess>, limits: RelayLimits,
    admission: LiveAdmission, address: string) {
    this.socket = socket;
    this.bus = bus;
    this.accesses = accesses;
    this.limits = limits;
    this.admission = admission;
    this.address = address;
  }

  public start(): void {
    this.bus.subscribe(this);
    this.authenticationTimer = setTimeout(() => this.socket.close(Resources.closeUnauthenticated, Resources.unauthenticated),
      this.limits.authenticationTimeout);
    this.connectionTimer = setTimeout(() => this.socket.close(Resources.closeConnectAgain, Resources.connectAgain), this.limits.connectionTime);
    this.pingTimer = setInterval(() => this.ping(), this.limits.pingInterval);
  }

  public message(text: string): void {
    this.messages++;
    if (this.messages > this.limits.maximumMessages) {
      this.socket.close(Resources.closePolicy, Resources.tooManyMessages);
      return;
    }
    try {
      const reader = JsonReader.parse(text);
      if (reader.hasField(Resources.authenticateField))
        this.authenticate(reader.readObject(Resources.authenticateField));
      else if (reader.hasField(Resources.subscribeField))
        this.subscribe(reader.readObject(Resources.subscribeField));
      else if (reader.hasField(Resources.unsubscribeField))
        this.unsubscribe(reader.readObject(Resources.unsubscribeField));
      else
        this.socket.close(Resources.closePolicy, Resources.unknownMessage);
    }
    catch (error) {
      if (!(error instanceof JsonException))
        throw error;
      this.socket.close(Resources.closePolicy, Resources.unknownMessage);
    }
  }

  public receive(notice: HostNotice): void {
    if (this.subscribed.get(notice.server)?.has(notice.repository) === true && this.grants.get(notice.server)?.allows(notice.repository) === true)
      this.socket.send(JSON.stringify(notice.toJson()));
  }

  public changed(change: AccessChange): void {
    if (this.checking.size > 0)
      this.missed.push(change);
    if ([...this.grants].some(([server, grant]) => change.affects(server, grant.reader.readable)))
      this.socket.close(Resources.closeConnectAgain, Resources.accessChanged);
  }

  public fail(): void {
    this.socket.close(Resources.closeFailed, Resources.connectionFailed);
  }

  public closed(): void {
    if (this.grants.size === 0)
      this.admission.settle(this.address);
    for (const grant of this.grants.values())
      this.admission.part(grant);
    this.admission.leave(this.address);
    this.bus.unsubscribe(this);
    this.ending.abort();
    clearTimeout(this.authenticationTimer);
    clearTimeout(this.connectionTimer);
    clearInterval(this.pingTimer);
  }

  private ping(): void {
    this.messages = 0;
    this.socket.ping();
  }

  private authenticate(request: JsonReader): void {
    if (!Resources.protocolVersions.includes(request.readInteger(Resources.versionField))) {
      this.socket.close(Resources.closeUnsupportedVersion, Resources.unsupportedVersion);
      return;
    }
    const server = request.readNonBlankString(Resources.serverField);
    const access = this.accesses.get(server);
    if (Object.isUndefined(access)) {
      this.socket.close(Resources.closePolicy, Resources.unknownServer);
      return;
    }
    if (this.grants.has(server) || this.checking.has(server)) {
      this.socket.close(Resources.closePolicy, Resources.alreadyAuthenticated);
      return;
    }
    const token = request.readNonBlankString(Resources.tokenField);
    if (!LiveSession.TOKEN.test(token) || this.admission.isRefused(server, token)) {
      this.socket.close(Resources.closeUnauthenticated, Resources.accessRefused);
      return;
    }
    const check = this.admission.startCheck(this.address, server, token);
    if (Object.isNull(check)) {
      this.socket.close(Resources.closeTryAgain, Resources.tooBusy);
      return;
    }
    clearTimeout(this.authenticationTimer);
    this.checking.add(server);
    void this.checkAsync(access, token, check);
  }

  private async checkAsync(access: IRepositoryAccess, token: string, check: LiveCheck): Promise<void> {
    try {
      const readable = await access.readableAsync(token, AbortSignal.any([this.ending.signal, AbortSignal.timeout(this.limits.accessTimeout)]));
      if (this.ending.signal.aborted)
        return;
      if (this.missed.some(t => t.affects(access.server, readable))) {
        this.socket.close(Resources.closeConnectAgain, Resources.accessChanged);
        return;
      }
      const grant = this.admission.join(check, access.server, readable, () => this.socket.close(Resources.closeConnectAgain, Resources.checkedAgain));
      if (grant instanceof LiveRefusal) {
        this.socket.close(grant.code, grant.reason);
        return;
      }
      if (this.grants.size === 0)
        this.admission.settle(this.address);
      this.grants.set(access.server, grant);
      this.socket.send(JSON.stringify({ [Resources.authenticatedField]: { [Resources.serverField]: access.server } }));
    }
    catch (error) {
      if (error instanceof AccessRefusedException) {
        this.admission.refuse(check);
        this.socket.close(Resources.closeUnauthenticated, Resources.accessRefused);
      }
      else if (error instanceof TooManyRepositoriesException)
        this.socket.close(Resources.closeTooMany, Resources.tooManyRepositories);
      else
        this.socket.close(Resources.closeTryAgain, Resources.accessFailed);
    }
    finally {
      this.checking.delete(access.server);
      if (this.checking.size === 0)
        this.missed = [];
      this.admission.endCheck(check);
    }
  }

  private subscribe(request: JsonReader): void {
    const server = request.readNonBlankString(Resources.serverField);
    const grant = this.grants.get(server);
    if (Object.isUndefined(grant)) {
      this.socket.close(Resources.closePolicy, Resources.notAuthenticated);
      return;
    }
    const subscribed = this.subscribedOn(server);
    const accepted: string[] = [];
    const refused: string[] = [];
    for (const repository of request.readStringArray(Resources.repositoriesField)) {
      if (grant.allows(repository) && (subscribed.has(repository) || this.subscriptions < this.limits.maximumSubscriptions)) {
        if (!subscribed.has(repository))
          this.subscriptions++;
        subscribed.add(repository);
        accepted.push(repository);
      }
      else
        refused.push(repository);
    }
    this.socket.send(JSON.stringify({ [Resources.subscribedField]: { [Resources.serverField]: server, [Resources.repositoriesField]: accepted,
      [Resources.refusedField]: refused } }));
  }

  private subscribedOn(server: string): Set<string> {
    const known = this.subscribed.get(server);
    if (!Object.isUndefined(known))
      return known;
    const subscribed = new Set<string>();
    this.subscribed.set(server, subscribed);
    return subscribed;
  }

  private unsubscribe(request: JsonReader): void {
    const server = request.readNonBlankString(Resources.serverField);
    if (!this.grants.has(server)) {
      this.socket.close(Resources.closePolicy, Resources.notAuthenticated);
      return;
    }
    const subscribed = this.subscribedOn(server);
    const removed: string[] = [];
    for (const repository of request.readStringArray(Resources.repositoriesField))
      if (subscribed.delete(repository)) {
        this.subscriptions--;
        removed.push(repository);
      }
    this.socket.send(JSON.stringify({ [Resources.unsubscribedField]: { [Resources.serverField]: server, [Resources.repositoriesField]: removed } }));
  }
}
