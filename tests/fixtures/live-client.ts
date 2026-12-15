/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { once } from "node:events";

import "@noldova/context.core";
import { WebSocket } from "ws";

export class LiveClient {
  public readonly socket: WebSocket;
  public readonly closed: Promise<number>;
  private readonly messages: string[] = [];
  private arrived: PromiseWithResolvers<void> = Promise.withResolvers<void>();

  public constructor(address: string, autoPong: boolean = true, from: string = "192.0.2.1") {
    this.socket = new WebSocket(address, { autoPong, headers: { "x-forwarded-for": from } });
    const closed = Promise.withResolvers<number>();
    this.closed = closed.promise;
    this.socket.on("message", t => {
      this.messages.push(String(t));
      this.arrived.resolve();
    });
    this.socket.on("close", t => closed.resolve(t));
  }

  public async openAsync(): Promise<void> {
    await once(this.socket, "open");
  }

  public async nextAsync(): Promise<string> {
    for (;;) {
      const message = this.messages.shift();
      if (!Object.isUndefined(message))
        return message;
      this.arrived = Promise.withResolvers<void>();
      await this.arrived.promise;
    }
  }

  public async askAsync(message: object): Promise<string> {
    this.socket.send(JSON.stringify(message));
    return this.nextAsync();
  }
}
