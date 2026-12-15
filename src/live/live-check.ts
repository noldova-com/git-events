/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class LiveCheck {
  public readonly address: string;
  public readonly key: string;
  public isOvertaken: boolean = false;
  public isSettled: boolean = false;

  public constructor(address: string, key: string) {
    this.address = address;
    this.key = key;
  }
}
