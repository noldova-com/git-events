/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { INoticeListener } from "../../src/interfaces/i-notice-listener.ts";
import type { AccessChange } from "../../src/notices/access-change.ts";
import type { HostNotice } from "../../src/notices/host-notice.ts";

export class Collector implements INoticeListener {
  public readonly received: HostNotice[] = [];
  public readonly changes: AccessChange[] = [];

  public receive(notice: HostNotice): void {
    this.received.push(notice);
  }

  public changed(change: AccessChange): void {
    this.changes.push(change);
  }

  public fail(): void {
    throw new Error("The collector never fails.");
  }
}
