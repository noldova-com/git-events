/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IRelayLog } from "../../src/interfaces/i-relay-log.ts";

export class RecordingLog implements IRelayLog {
  public readonly lines: string[] = [];

  public write(line: string): void {
    this.lines.push(line);
  }
}
