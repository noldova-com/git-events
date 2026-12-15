/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { BodyRoom } from "./body-room.ts";

export class DeliveryBody {
  private static readonly TOO_SLOW: number = 408;
  private static readonly TOO_LARGE: number = 413;
  private static readonly TOO_BUSY: number = 503;
  private static readonly FIRST_SIZE: number = 64 * 1024;

  private readonly room: BodyRoom;
  private readonly address: string;
  private readonly maximum: number;
  private content: Buffer = Buffer.alloc(0);
  private length: number = 0;
  private refused: number | null = null;

  public constructor(room: BodyRoom, address: string, maximum: number) {
    this.room = room;
    this.address = address;
    this.maximum = maximum;
  }

  public get refusal(): number | null {
    return this.refused;
  }

  public add(chunk: Buffer): void {
    if (!Object.isNull(this.refused))
      return;
    const length = this.length + chunk.length;
    if (length > this.maximum)
      this.refuse(DeliveryBody.TOO_LARGE);
    else if (length > this.content.length && !this.grow(length))
      this.refuse(DeliveryBody.TOO_BUSY);
    else {
      chunk.copy(this.content, this.length);
      this.length = length;
    }
  }

  public read(): Buffer {
    return this.content.subarray(0, this.length);
  }

  public expire(): void {
    this.refuse(DeliveryBody.TOO_SLOW);
  }

  public release(): void {
    this.room.release(this.address, this.content.length);
    this.content = Buffer.alloc(0);
    this.length = 0;
  }

  private grow(length: number): boolean {
    const size = Math.min(this.maximum, Math.max(length, this.content.length * 2, DeliveryBody.FIRST_SIZE));
    if (!this.room.take(this.address, size))
      return false;
    const content = Buffer.alloc(size);
    this.content.copy(content);
    this.room.release(this.address, this.content.length);
    this.content = content;
    return true;
  }

  private refuse(status: number): void {
    this.refused = status;
    this.release();
  }
}
