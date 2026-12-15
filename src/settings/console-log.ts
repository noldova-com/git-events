/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IRelayLog } from "../interfaces/i-relay-log.ts";

export class ConsoleLog implements IRelayLog {
  public write(line: string): void {
    process.stdout.write(`${line}\n`);
  }
}
