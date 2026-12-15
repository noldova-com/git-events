/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IClock } from "../../src/interfaces/i-clock.ts";

export class ManualClock implements IClock {
  public time: number = 1_000_000;

  public now(): number {
    return this.time;
  }
}
