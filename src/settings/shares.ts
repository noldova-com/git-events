/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class Shares {
  private readonly taken: Map<string, number> = new Map<string, number>();
  private readonly maximum: number;

  public constructor(maximum: number) {
    this.maximum = maximum;
  }

  public get size(): number {
    return this.taken.size;
  }

  public take(key: string, amount: number = 1): boolean {
    const taken = this.of(key) + amount;
    if (taken > this.maximum)
      return false;
    this.taken.set(key, taken);
    return true;
  }

  public release(key: string, amount: number = 1): void {
    const taken = this.of(key) - amount;
    if (taken > 0)
      this.taken.set(key, taken);
    else
      this.taken.delete(key);
  }

  private of(key: string): number {
    return this.taken.get(key) ?? 0;
  }
}
