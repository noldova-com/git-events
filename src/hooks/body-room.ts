/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Shares } from "../settings/shares.ts";

export class BodyRoom {
  private readonly maximum: number;
  private readonly byAddress: Shares;
  private taken: number = 0;

  public constructor(maximum: number, maximumByAddress: number = maximum) {
    this.maximum = maximum;
    this.byAddress = new Shares(maximumByAddress);
  }

  public get held(): number {
    return this.taken;
  }

  public take(address: string, length: number): boolean {
    if (this.taken + length > this.maximum || !this.byAddress.take(address, length))
      return false;
    this.taken += length;
    return true;
  }

  public release(address: string, length: number): void {
    this.byAddress.release(address, length);
    this.taken -= length;
  }
}
