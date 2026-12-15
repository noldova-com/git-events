/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Resources } from "../resources.ts";

export class LiveRefusal {
  public static readonly notInstalled: LiveRefusal = new LiveRefusal(Resources.closeNotInstalled, Resources.notInstalled);
  public static readonly overtaken: LiveRefusal = new LiveRefusal(Resources.closeConnectAgain, Resources.checkedAgain);
  public static readonly noRoom: LiveRefusal = new LiveRefusal(Resources.closeTryAgain, Resources.noRoom);

  public readonly code: number;
  public readonly reason: string;

  private constructor(code: number, reason: string) {
    this.code = code;
    this.reason = reason;
  }
}
