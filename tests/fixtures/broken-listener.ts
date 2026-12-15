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

export class BrokenListener implements INoticeListener {
  public failures: number = 0;
  private readonly failsTwice: boolean;

  public constructor(failsTwice: boolean = false) {
    this.failsTwice = failsTwice;
  }

  public receive(_notice: HostNotice): void {
    throw new Error("private-broken");
  }

  public changed(_change: AccessChange): void {
    throw new Error("private-broken");
  }

  public fail(): void {
    this.failures++;
    if (this.failsTwice)
      throw new Error("private-broken");
  }
}
