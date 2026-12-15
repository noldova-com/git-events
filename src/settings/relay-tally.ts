/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IRelayLog } from "../interfaces/i-relay-log.ts";
import { Resources } from "../resources.ts";

export class RelayTally {
  private readonly counts: Map<string, number> = new Map<string, number>();
  private readonly log: IRelayLog;

  public constructor(log: IRelayLog) {
    this.log = log;
  }

  public count(name: string, code: number): void {
    const key = `${name} ${code}`;
    this.counts.set(key, (this.counts.get(key) ?? 0) + 1);
  }

  public report(): void {
    if (this.counts.size === 0)
      return;
    this.log.write(`${Resources.reportStart}${[...this.counts].map(([name, count]) => `${name}: ${count}`).join(", ")}.`);
    this.counts.clear();
  }
}
