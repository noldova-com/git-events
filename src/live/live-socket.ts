/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { WebSocket } from "ws";

import type { IWebSocket } from "../interfaces/i-web-socket.ts";
import type { IWebSocketHandler } from "../interfaces/i-web-socket-handler.ts";
import { Resources } from "../resources.ts";
import type { RelayTally } from "../settings/relay-tally.ts";

export class LiveSocket implements IWebSocket {
  private readonly socket: WebSocket;
  private readonly tally: RelayTally;
  private readonly maximumUnsent: number;
  private isAnswered: boolean = true;

  public constructor(socket: WebSocket, tally: RelayTally, maximumUnsent: number = Resources.maximumUnsent) {
    this.socket = socket;
    this.tally = tally;
    this.maximumUnsent = maximumUnsent;
  }

  private get isOpen(): boolean {
    return this.socket.readyState === this.socket.OPEN;
  }

  public start(handler: IWebSocketHandler): void {
    this.socket.on("message", (data, isBinary) => {
      if (!this.isOpen)
        return;
      if (isBinary)
        this.close(Resources.closeUnsupported, Resources.unknownMessage);
      else
        handler.message(String(data));
    });
    this.socket.on("pong", () => {
      this.isAnswered = true;
    });
    this.socket.on("error", () => this.socket.close());
    this.socket.on("close", () => handler.closed());
  }

  public send(text: string): void {
    if (!this.isOpen)
      return;
    this.socket.send(text);
    if (this.socket.bufferedAmount > this.maximumUnsent)
      this.cut();
  }

  public ping(): void {
    if (!this.isOpen)
      return;
    if (!this.isAnswered) {
      this.cut();
      return;
    }
    this.isAnswered = false;
    this.socket.ping();
  }

  public close(code: number, reason: string): void {
    if (this.isOpen)
      this.tally.count(Resources.closeCount, code);
    this.socket.close(code, reason);
  }

  private cut(): void {
    this.tally.count(Resources.cutCount, Resources.closeCut);
    this.socket.terminate();
  }
}
