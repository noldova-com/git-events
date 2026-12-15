/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { INoticeListener } from "../interfaces/i-notice-listener.ts";
import type { IRelayLog } from "../interfaces/i-relay-log.ts";
import { Resources } from "../resources.ts";
import type { AccessChange } from "./access-change.ts";
import type { HostNotice } from "./host-notice.ts";

export class NoticeBus {
  private readonly listeners: Set<INoticeListener> = new Set<INoticeListener>();
  private readonly log: IRelayLog;

  public constructor(log: IRelayLog) {
    this.log = log;
  }

  public get size(): number {
    return this.listeners.size;
  }

  public subscribe(listener: INoticeListener): void {
    this.listeners.add(listener);
  }

  public unsubscribe(listener: INoticeListener): void {
    this.listeners.delete(listener);
  }

  public publish(notice: HostNotice): void {
    for (const listener of [...this.listeners])
      this.pass(listener, () => listener.receive(notice));
  }

  public announce(change: AccessChange): void {
    for (const listener of [...this.listeners])
      this.pass(listener, () => listener.changed(change));
  }

  private pass(listener: INoticeListener, tell: () => void): void {
    try {
      tell();
    }
    catch {
      this.listeners.delete(listener);
      NoticeBus.attempt(() => this.log.write(Resources.connectionFailed));
      NoticeBus.attempt(() => listener.fail());
    }
  }

  private static attempt(run: () => void): void {
    try {
      run();
    }
    catch {
      return;
    }
  }
}
