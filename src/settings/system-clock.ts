/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IClock } from "../interfaces/i-clock.ts";

export class SystemClock implements IClock {
  public now(): number {
    return Date.now();
  }
}
