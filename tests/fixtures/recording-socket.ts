/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { IWebSocket } from "../../src/interfaces/i-web-socket.ts";

export class RecordingSocket implements IWebSocket {
  public readonly sent: string[] = [];
  public readonly closes: string[] = [];
  public pings: number = 0;
  public failure: Error | null = null;

  public send(text: string): void {
    if (!Object.isNull(this.failure))
      throw this.failure;
    this.sent.push(text);
  }

  public ping(): void {
    this.pings++;
  }

  public close(code: number, reason: string): void {
    this.closes.push(`${code} ${reason}`);
  }
}
