/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import assert from "node:assert/strict";
import { once } from "node:events";
import type { AddressInfo } from "node:net";

import "@noldova/context.core";
import { afterEach, beforeEach, describe, it } from "vitest";
import { WebSocketServer } from "ws";

import type { IWebSocketHandler } from "../../src/interfaces/i-web-socket-handler.ts";
import { LiveSocket } from "../../src/live/live-socket.ts";
import { RelayTally } from "../../src/settings/relay-tally.ts";
import { LiveClient } from "../fixtures/live-client.ts";
import { RecordingLog } from "../fixtures/recording-log.ts";

const log = new RecordingLog();
const tally = new RelayTally(log);

class Echo implements IWebSocketHandler {
  public readonly messages: string[] = [];
  public readonly ended: PromiseWithResolvers<void> = Promise.withResolvers<void>();
  private readonly socket: LiveSocket;

  public constructor(socket: LiveSocket) {
    this.socket = socket;
  }

  public message(text: string): void {
    this.messages.push(text);
    if (text === "leave")
      this.socket.close(4001, "Left.");
    else
      this.socket.send(text);
  }

  public closed(): void {
    this.ended.resolve();
  }
}

class Pair {
  public readonly client: LiveClient;
  public readonly socket: LiveSocket;
  public readonly echo: Echo;

  private constructor(client: LiveClient, socket: LiveSocket) {
    this.client = client;
    this.socket = socket;
    this.echo = new Echo(socket);
    socket.start(this.echo);
  }

  public static async openAsync(server: WebSocketServer, autoPong: boolean = true, maximumUnsent?: number): Promise<Pair> {
    const { promise, resolve } = Promise.withResolvers<Pair>();
    const { port }: AddressInfo = Pair.addressOf(server);
    const client = new LiveClient(`ws://127.0.0.1:${port}`, autoPong);
    server.once("connection", t => resolve(new Pair(client, new LiveSocket(t, tally, maximumUnsent))));
    await client.openAsync();
    return promise;
  }

  private static addressOf(server: WebSocketServer): AddressInfo {
    const address = server.address();
    if (Object.isString(address) || Object.isNull(address))
      throw new Error("The server isn't listening.");
    return address;
  }
}

describe("LiveSocket", () => {
  let server: WebSocketServer;

  beforeEach(async () => {
    server = new WebSocketServer({ port: 0, host: "127.0.0.1", maxPayload: 100 });
    await once(server, "listening");
  });
  afterEach(() => {
    for (const socket of server.clients)
      socket.terminate();
    server.close();
  });

  it("passes text both ways, and drops what arrives or is sent once it is closing", async () => {
    const pair = await Pair.openAsync(server);

    pair.client.socket.send("hello");
    assert.equal(await pair.client.nextAsync(), "hello");
    pair.client.socket.send("leave");
    pair.client.socket.send("too late");

    assert.equal(await pair.client.closed, 4001);
    await pair.echo.ended.promise;
    pair.socket.send("ignored");
    pair.socket.ping();
    pair.socket.close(1008, "Again.");
    tally.report();
    assert.equal(log.lines.at(-1), "Since the last report: connections closed 4001: 1.");
    assert.deepEqual(pair.echo.messages, ["hello", "leave"]);
  });

  it("closes a connection that sends binary data or a message over the limit", async () => {
    const binary = await Pair.openAsync(server);
    const large = await Pair.openAsync(server);

    binary.client.socket.send(Buffer.from("a"));
    large.client.socket.send("x".repeat(101));

    assert.equal(await binary.client.closed, 1003);
    assert.equal(await large.client.closed, 1009);
    await Promise.all([binary.echo.ended.promise, large.echo.ended.promise]);
    assert.deepEqual([...binary.echo.messages, ...large.echo.messages], []);
  });

  it("keeps a connection that answers its pings and ends one that doesn't", async () => {
    const answering = await Pair.openAsync(server);
    const silent = await Pair.openAsync(server, false);

    answering.socket.ping();
    await once(answering.client.socket, "ping");
    assert.equal(await answering.client.askAsync({ after: "pong" }), '{"after":"pong"}');
    answering.socket.ping();
    await once(answering.client.socket, "ping");
    silent.socket.ping();
    await once(silent.client.socket, "ping");
    silent.socket.ping();

    assert.equal(await silent.client.closed, 1006);
    assert.equal(await answering.client.askAsync({ still: "open" }), '{"still":"open"}');
  });

  it("ends a connection that leaves more unread than its limit", async () => {
    const pair = await Pair.openAsync(server, true, 1024 * 1024);
    pair.client.socket.pause();

    for (let count = 0; count < 2000; count++)
      pair.socket.send("x".repeat(64 * 1024));

    await pair.echo.ended.promise;
    pair.client.socket.resume();
    assert.equal(await pair.client.closed, 1006);
    tally.report();
    assert.match(String(log.lines.at(-1)), /connections cut 1006: [1-9]/u);
  });
});
