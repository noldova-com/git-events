/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { AccessChange } from "../notices/access-change.ts";
import type { HostNotice } from "../notices/host-notice.ts";

export interface INoticeListener {
  receive(notice: HostNotice): void;
  changed(change: AccessChange): void;
  fail(): void;
}
