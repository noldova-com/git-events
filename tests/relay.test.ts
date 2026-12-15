/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import assert from "node:assert/strict";

import { afterEach, beforeEach, describe, it } from "vitest";

import { FakeGitHub } from "./fixtures/fake-github.ts";
import { LiveClient } from "./fixtures/live-client.ts";
import { RunningRelay } from "./fixtures/running-relay.ts";
import { SignedDelivery } from "./fixtures/signed-delivery.ts";

describe("Relay", () => {
  const github = new FakeGitHub();

  beforeEach(() => github.startAsync());
  afterEach(() => github.stopAsync());

  it("serves a whole exchange and prints only its port: no token, no repository and nothing from a delivery", async () => {
    const relay = new RunningRelay(github.address);
    const port = await relay.portAsync();
    const client = new LiveClient(`ws://127.0.0.1:${port}/live`);
    await client.openAsync();
    const body = JSON.stringify({ action: "closed", repository: { id: 11, full_name: "octo/private-name" }, issue: { number: 9, title: "private-title" } });
    const broken = `private-broken ${body}`;

    await client.askAsync({ authenticate: { v: 1, server: "github.com", token: "private-token" } });
    await client.askAsync({ subscribe: { server: "github.com", repositories: ["11", "777"] } });
    for (const content of [body, broken])
      for (const signature of [SignedDelivery.sign(Buffer.from(content)), "private-signature"])
        await fetch(`http://127.0.0.1:${port}/hooks/github/${FakeGitHub.APP_ID}`, { method: "POST", body: content,
          headers: { "x-github-event": "issues", "x-hub-signature-256": signature, "x-forwarded-for": "192.0.2.1" } });
    const notice = await client.nextAsync();
    client.socket.send("private-message");
    const closing = await client.closed;
    await relay.stopAsync();

    assert.equal(notice, '{"v":1,"server":"github.com","repository":"11","kind":"issue","pullRequest":null,"commit":null,"run":null,"issue":9}');
    assert.equal(closing, 1008);
    assert.equal(relay.output, `The relay listens on port ${port}.\n`);
  });
});
