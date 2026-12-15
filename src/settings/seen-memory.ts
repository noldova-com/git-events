/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IClock } from "../interfaces/i-clock.ts";

export class SeenMemory {
  private readonly seenAt: Map<string, number> = new Map<string, number>();
  private readonly span: number;
  private readonly maximum: number;
  private readonly clock: IClock;

  public constructor(span: number, maximum: number, clock: IClock) {
    this.span = span;
    this.maximum = maximum;
    this.clock = clock;
  }

  public get size(): number {
    return this.seenAt.size;
  }

  public knows(id: string): boolean {
    this.forget(this.seenAt.size);
    return this.seenAt.has(id);
  }

  public remember(id: string): void {
    this.seenAt.set(id, this.clock.now());
    this.forget(this.maximum);
  }

  private forget(maximum: number): void {
    const now = this.clock.now();
    for (const [seen, at] of this.seenAt) {
      if (now - at < this.span && this.seenAt.size <= maximum)
        break;
      this.seenAt.delete(seen);
    }
  }
}
