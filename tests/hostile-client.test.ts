/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import assert from "node:assert/strict";
import { connect, type Socket } from "node:net";

import "@noldova/context.core";
import { afterEach, beforeEach, describe, it } from "vitest";

import { FakeGitHub } from "./fixtures/fake-github.ts";
import { LiveClient } from "./fixtures/live-client.ts";
import { RunningRelay } from "./fixtures/running-relay.ts";
import { SignedDelivery } from "./fixtures/signed-delivery.ts";

describe("One hostile client", () => {
  const hostile = "203.0.113.5";
  const authenticate = { authenticate: { v: 1, server: "github.com", token: "ghu_made_up" } };
  const issue = Buffer.from(JSON.stringify({ action: "closed", repository: { id: 11 }, issue: { number: 9 } }));
  let github: FakeGitHub;
  let relay: RunningRelay;
  let port: string;
  let sockets: Socket[];
  let clients: LiveClient[];

  beforeEach(async () => {
    github = new FakeGitHub();
    sockets = [];
    clients = [];
    await github.startAsync();
    relay = new RunningRelay(github.address);
    port = await relay.portAsync();
  });
  afterEach(async () => {
    for (const socket of sockets)
      socket.destroy();
    for (const client of clients)
      client.socket.terminate();
    await relay.stopAsync();
    await github.stopAsync();
  });

  async function stallAsync(): Promise<void> {
    const { promise, resolve } = Promise.withResolvers<void>();
    const socket = connect(Number(port), "127.0.0.1");
    sockets.push(socket);
    socket.on("error", () => resolve());
    socket.on("close", () => resolve());
    socket.write(`POST /hooks/github/${FakeGitHub.APP_ID} HTTP/1.1\r\nHost: a\r\nX-Forwarded-For: ${hostile}\r\nX-Hub-Signature-256: sha256=${"0".repeat(64)}\r\n`
      + `Content-Length: ${2 * 1024 * 1024}\r\n\r\n`);
    socket.write(Buffer.alloc(2 * 1024 * 1024 - 1), () => resolve());
    await promise;
  }

  async function enterAsync(from: string): Promise<LiveClient | null> {
    const client = new LiveClient(`ws://127.0.0.1:${port}/live`, true, from);
    clients.push(client);
    const opened = Promise.withResolvers<boolean>();
    client.socket.on("open", () => opened.resolve(true));
    client.socket.on("error", () => opened.resolve(false));
    return await opened.promise ? client : null;
  }

  it("can't keep real deliveries out with requests that stall", async () => {
    await Promise.all(Array.from({ length: 8 }, () => stallAsync()));
    for (let count = 0; count < 200; count++)
      await (await fetch(`http://127.0.0.1:${port}/health`)).text();

    const answer = await fetch(`http://127.0.0.1:${port}/hooks/github/${FakeGitHub.APP_ID}`, { method: "POST", body: issue,
      headers: { "x-github-event": "issues", "x-hub-signature-256": SignedDelivery.sign(issue), "x-forwarded-for": "192.0.2.1" } });

    assert.equal(answer.status, 202);
  });

  it("can't take every connection, with or without signing in, and others still get in", async () => {
    let strangers = 0;
    while (strangers < 150 && !Object.isNull(await enterAsync(hostile)))
      strangers++;
    let members = 0;
    for (let address = 1; address <= 30; address++) {
      const client = await enterAsync(`198.51.100.${address}`);
      assert.ok(client);
      client.socket.send(JSON.stringify(authenticate));
      if (await Promise.race([client.nextAsync(), client.closed]) !== 1013)
        members++;
    }
    const other = await enterAsync("192.0.2.1");

    assert.deepEqual([strangers, members, !Object.isNull(other)], [20, 20, true]);
  }, 30_000);

  it("can't make the relay hold answers before it signs in", async () => {
    const stranger = await enterAsync(hostile);
    assert.ok(stranger);

    stranger.socket.send(JSON.stringify({ unsubscribe: { server: "x".repeat(16_000), repositories: [] } }));

    assert.equal(await Promise.race([stranger.nextAsync(), stranger.closed]), 1008);
  });
});
