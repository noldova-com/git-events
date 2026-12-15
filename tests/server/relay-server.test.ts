/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import assert from "node:assert/strict";
import { connect, type Socket } from "node:net";

import { afterEach, beforeEach, describe, it } from "vitest";

import { BodyRoom } from "../../src/hooks/body-room.ts";
import { DeliveryHandler } from "../../src/hooks/delivery-handler.ts";
import { GitHubDeliveries } from "../../src/hooks/github-deliveries.ts";
import type { IRepositoryAccess } from "../../src/interfaces/i-repository-access.ts";
import { NoticeBus } from "../../src/notices/notice-bus.ts";
import { RelayServer } from "../../src/server/relay-server.ts";
import { RelayLimits } from "../../src/settings/relay-limits.ts";
import { RelayTally } from "../../src/settings/relay-tally.ts";
import { SeenMemory } from "../../src/settings/seen-memory.ts";
import { Collector } from "../fixtures/collector.ts";
import { FixedAccess } from "../fixtures/fixed-access.ts";
import { LiveClient } from "../fixtures/live-client.ts";
import { ManualClock } from "../fixtures/manual-clock.ts";
import { RecordingLog } from "../fixtures/recording-log.ts";
import { SignedDelivery } from "../fixtures/signed-delivery.ts";

class Relay {
  public readonly bus: NoticeBus = new NoticeBus(new RecordingLog());
  public readonly collector: Collector = new Collector();
  public readonly room: BodyRoom;
  public readonly log: RecordingLog = new RecordingLog();
  public readonly tally: RelayTally = new RelayTally(this.log);
  public readonly server: RelayServer;

  public constructor(limits: RelayLimits = new RelayLimits({ maximumConnections: 2 }),
    room: BodyRoom = new BodyRoom(8 * 1024 * 1024, 4 * 1024 * 1024)) {
    this.room = room;
    const access = new FixedAccess("github.com", new Set(["123"]));
    this.server = new RelayServer(new DeliveryHandler(new GitHubDeliveries([SignedDelivery.SECRET]), new SeenMemory(60_000, 1000, new ManualClock()), this.bus), "42",
      this.room, this.bus, new Map<string, IRepositoryAccess>([["github.com", access]]), limits, new ManualClock(), this.tally, "x-forwarded-for", "1.2.3");
    this.bus.subscribe(this.collector);
  }

  public static hook(address: string): string {
    return `POST /hooks/github/42 HTTP/1.1\r\nHost: a\r\nX-Forwarded-For: ${address}\r\nX-Hub-Signature-256: sha256=${"0".repeat(64)}\r\n`;
  }

  public get base(): string {
    return `http://127.0.0.1:${this.port}`;
  }

  public get live(): string {
    return `ws://127.0.0.1:${this.port}/live`;
  }

  public get port(): number {
    return this.server.port;
  }

  public startAsync(): Promise<void> {
    return this.server.listenAsync(0, "127.0.0.1");
  }

  public async deliverAsync(event: string, body: Buffer, delivery: string, signature: string = SignedDelivery.sign(body),
    address: string = "192.0.2.1"): Promise<number> {
    const headers = { "x-github-event": event, "x-github-delivery": delivery, "x-hub-signature-256": signature, "content-type": "application/json",
      "x-forwarded-for": address };
    return (await fetch(`${this.base}/hooks/github/42`, { method: "POST", headers, body })).status;
  }

  public stall(address: string): Socket {
    const socket = connect(this.port, "127.0.0.1");
    socket.on("error", () => undefined);
    socket.write(`${Relay.hook(address)}Content-Length: 1000\r\n\r\n{`);
    return socket;
  }

  public async rawAsync(request: string): Promise<string> {
    const socket = connect(this.port, "127.0.0.1");
    const chunks: Buffer[] = [];
    const closed = Promise.withResolvers<void>();
    socket.on("data", (t: Buffer) => chunks.push(t));
    socket.on("error", () => undefined);
    socket.on("close", () => closed.resolve());
    socket.write(request);
    await closed.promise;
    return String(Buffer.concat(chunks)).split("\r\n")[0] ?? "";
  }
}

describe("RelayServer", () => {
  const issue = Buffer.from(JSON.stringify({ action: "closed", repository: { id: 123 }, issue: { number: 9 } }));
  let relay: Relay;

  beforeEach(async () => {
    relay = new Relay();
    await relay.startAsync();
  });
  afterEach(() => relay.server.closeAsync());

  it("reports its version and protocols, and answers 404 to any other path or method", async () => {
    const health = await fetch(`${relay.base}/health?full=1`);

    assert.equal(health.status, 200);
    assert.deepEqual(await health.json(), { version: "1.2.3", protocols: [1] });
    assert.equal((await fetch(`${relay.base}/hooks/github/42`)).status, 404);
    assert.equal((await fetch(`${relay.base}/hooks/github/43`, { method: "POST", body: "{}" })).status, 404);
    assert.equal((await fetch(`${relay.base}/`)).status, 404);
  });

  it("goes on working after a request for a path that isn't an address", async () => {
    assert.equal(await relay.rawAsync("GET // HTTP/1.1\r\nHost: a\r\nConnection: close\r\n\r\n"), "HTTP/1.1 404 Not Found");
    assert.equal(await relay.rawAsync("GET // HTTP/1.1\r\nHost: a\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n"), "HTTP/1.1 404 Not Found");
    assert.equal((await fetch(`${relay.base}/health`)).status, 200);
  });

  it("publishes a signed delivery, and answers one it doesn't follow or can't read", async () => {
    assert.equal(await relay.deliverAsync("issues", issue, "d1"), 202);
    assert.equal(await relay.deliverAsync("ping", Buffer.from('{"zen":"z"}'), "d2"), 202);
    assert.equal(await relay.deliverAsync("issues", Buffer.from("not json"), "d3"), 400);

    assert.deepEqual(relay.collector.received.map(t => t.issue), [9]);
    assert.equal(relay.room.held, 0);
  });

  it("refuses a forged delivery: unsigned, with a malformed signature, or signed with another secret", async () => {
    const unsigned = await fetch(`${relay.base}/hooks/github/42`, { method: "POST", headers: { "x-github-event": "issues" }, body: issue });

    assert.equal(unsigned.status, 401);
    assert.equal(await relay.deliverAsync("issues", issue, "d1", "sha256=00"), 401);
    assert.equal(await relay.deliverAsync("issues", issue, "d1", SignedDelivery.sign(issue, Buffer.from("another secret"))), 401);
    assert.deepEqual(relay.collector.received, []);
  });

  it("refuses a delivery that doesn't name its client's address, so nobody can get around the limits", async () => {
    assert.equal(await relay.deliverAsync("issues", issue, "d1", SignedDelivery.sign(issue), "unknown"), 403);
    assert.equal(relay.collector.received.length, 0);
  });

  it("drops a replayed delivery, also under another delivery id, another event name or another spelling of its signature", async () => {
    const signature = SignedDelivery.sign(issue);

    assert.equal(await relay.deliverAsync("issues", issue, "d1"), 202);
    assert.equal(await relay.deliverAsync("issues", issue, "d1"), 200);
    assert.equal(await relay.deliverAsync("issues", issue, "d2"), 200);
    assert.equal(await relay.deliverAsync("status", issue, "d3"), 200);
    assert.equal(await relay.deliverAsync("issues", issue, "d4", `sha256=${signature.slice(7).toUpperCase()}`), 200);
    assert.equal(relay.collector.received.length, 1);
  });

  it("refuses a body over the limit, and one that comes while the room for bodies is full", async () => {
    assert.equal(await relay.rawAsync(`${Relay.hook("192.0.2.1")}Content-Length: ${2 * 1024 * 1024 + 1}\r\n\r\n`), "HTTP/1.1 413 Payload Too Large");
    for (const address of ["192.0.2.8", "192.0.2.9"])
      relay.room.take(address, 4 * 1024 * 1024);
    assert.equal(await relay.deliverAsync("issues", issue, "d2"), 503);
    for (const address of ["192.0.2.8", "192.0.2.9"])
      relay.room.release(address, 4 * 1024 * 1024);
    assert.equal(await relay.deliverAsync("issues", issue, "d3"), 202);
  });

  it("ends a delivery without a length as soon as it is over the limit, and gives its room back", async () => {
    const chunk = `${(64 * 1024).toString(16)}\r\n${" ".repeat(64 * 1024)}\r\n`;

    await relay.rawAsync(`${Relay.hook("192.0.2.1")}Transfer-Encoding: chunked\r\n\r\n${chunk.repeat(40)}`);

    assert.equal(await relay.deliverAsync("issues", issue, "d1"), 202);
    assert.equal(relay.room.held, 0);
  });

  it("takes a real delivery while another address holds all the room it may with deliveries that stall", async () => {
    const block = 64 * 1024;
    const small = new Relay(new RelayLimits(), new BodyRoom(2 * block, block));
    await small.startAsync();
    const stalled = small.stall("203.0.113.5");
    while (small.room.held < block)
      await new Promise(t => setImmediate(t));

    assert.equal(await small.deliverAsync("issues", issue, "d1", SignedDelivery.sign(issue), "203.0.113.5"), 503);
    assert.equal(await small.deliverAsync("issues", issue, "d1"), 202);
    stalled.destroy();
    await small.server.closeAsync();
  });

  it("ends a delivery that takes too long, and gives its room back", async () => {
    const hasty = new Relay(new RelayLimits({ bodyTime: 50 }));
    await hasty.startAsync();

    assert.equal(await hasty.rawAsync(`${Relay.hook("192.0.2.1")}Content-Length: 10\r\n\r\n{`), "HTTP/1.1 408 Request Timeout");

    assert.equal(hasty.room.held, 0);
    await hasty.server.closeAsync();
  });

  it("reports how it answered at intervals, with nothing about who or what", async () => {
    const telling = new Relay(new RelayLimits({ reportTime: 20 }));
    await telling.startAsync();
    await telling.deliverAsync("issues", issue, "d1");
    await telling.deliverAsync("issues", issue, "d1", "sha256=00");

    while (telling.log.lines.join().match(/deliveries/gu)?.length !== 2)
      await new Promise(t => setImmediate(t));

    assert.match(telling.log.lines.join(" "), /^(?:Since the last report: (?:deliveries (?:202|401): 1(?:, )?)+\. ?)+$/u);
    await telling.server.closeAsync();
  });

  it("passes a delivery's notice to an app that authenticated and subscribed, and closes it as going away when it stops", async () => {
    const client = new LiveClient(relay.live);
    await client.openAsync();

    assert.equal(await client.askAsync({ authenticate: { v: 1, server: "github.com", token: "t" } }), '{"authenticated":{"server":"github.com"}}');
    await client.askAsync({ subscribe: { server: "github.com", repositories: ["123"] } });
    await relay.deliverAsync("issues", issue, "d1");

    assert.equal(await client.nextAsync(),
      '{"v":1,"server":"github.com","repository":"123","kind":"issue","pullRequest":null,"commit":null,"run":null,"issue":9}');
    assert.equal(relay.server.connections, 1);
    await relay.server.closeAsync();
    assert.equal(await client.closed, 1001);
    assert.equal(relay.server.connections, 0);
  });

  it("closes an app's connection as soon as GitHub says that a repository it reads became private", async () => {
    const client = new LiveClient(relay.live);
    await client.openAsync();
    await client.askAsync({ authenticate: { v: 1, server: "github.com", token: "t" } });

    assert.equal(await relay.deliverAsync("repository", Buffer.from(JSON.stringify({ action: "privatized", repository: { id: 123 } })), "d1"), 202);

    assert.equal(await client.closed, 4003);
  });

  it("stops within its closing time when an app doesn't answer the close", async () => {
    const client = new LiveClient(relay.live);
    await client.openAsync();
    client.socket.pause();

    await relay.server.closeAsync();

    assert.equal(relay.server.connections, 0);
    client.socket.resume();
    await client.closed;
  });

  it("refuses an upgrade to another path, one that isn't a WebSocket handshake, and one over its number of connections", async () => {
    const upgrade = "HTTP/1.1\r\nHost: a\r\nX-Forwarded-For: 192.0.2.1\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Version: 13\r\n";
    const key = "Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n";

    assert.equal(await relay.rawAsync(`GET /other ${upgrade}${key}\r\n`), "HTTP/1.1 404 Not Found");
    for (let count = 0; count < 3; count++)
      assert.equal(await relay.rawAsync(`GET /live ${upgrade}\r\n`), "HTTP/1.1 400 Bad Request");
    assert.equal(await relay.rawAsync(`GET /live ${upgrade}${key}Origin: https://example.com\r\n\r\n`), "HTTP/1.1 403 Forbidden");
    assert.equal(await relay.rawAsync(`GET /live ${upgrade.replace("192.0.2.1", "unknown")}${key}\r\n`), "HTTP/1.1 403 Forbidden");
    for (const client of [new LiveClient(relay.live), new LiveClient(relay.live)])
      await client.openAsync();
    assert.equal(await relay.rawAsync(`GET /live ${upgrade}${key}\r\n`), "HTTP/1.1 503 Service Unavailable");
  });

  it("keeps passing notices to an app that is in while others take every place for strangers and fill the room for bodies", async () => {
    const busy = new Relay(new RelayLimits({ maximumConnections: 10, maximumStrangers: 2 }));
    await busy.startAsync();
    const member = new LiveClient(busy.live);
    await member.openAsync();
    await member.askAsync({ authenticate: { v: 1, server: "github.com", token: "t" } });
    await member.askAsync({ subscribe: { server: "github.com", repositories: ["123"] } });
    const strangers = [new LiveClient(busy.live), new LiveClient(busy.live)];
    for (const stranger of strangers)
      await stranger.openAsync();
    const refused = new LiveClient(busy.live);
    refused.socket.on("error", () => undefined);
    await refused.closed;
    const slow = busy.stall("203.0.113.5");

    assert.equal(await busy.deliverAsync("issues", issue, "d1"), 202);

    assert.equal(JSON.parse(await member.nextAsync()).issue, 9);
    assert.equal((await fetch(`${busy.base}/health`)).status, 200);
    slow.destroy();
    await busy.server.closeAsync();
  });

  it("fails to listen on a port in use, and has no port until it listens", async () => {
    const other = new Relay();
    await assert.rejects(other.server.listenAsync(relay.port, "127.0.0.1"), { code: "EADDRINUSE" });
    assert.equal(other.port, 0);
  });
});
