/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import assert from "node:assert/strict";

import { describe, it } from "vitest";

import { DeliveryHandler } from "../../src/hooks/delivery-handler.ts";
import { GitHubDeliveries } from "../../src/hooks/github-deliveries.ts";
import type { IClock } from "../../src/interfaces/i-clock.ts";
import { SeenMemory } from "../../src/settings/seen-memory.ts";
import { NoticeBus } from "../../src/notices/notice-bus.ts";
import { BrokenListener } from "../fixtures/broken-listener.ts";
import { Collector } from "../fixtures/collector.ts";
import { ManualClock } from "../fixtures/manual-clock.ts";
import { RecordingLog } from "../fixtures/recording-log.ts";
import { SignedDelivery } from "../fixtures/signed-delivery.ts";

describe("DeliveryHandler", () => {
  const body = Buffer.from(JSON.stringify({ action: "closed", repository: { id: 123 }, issue: { number: 9 } }));

  it("forgets a forged delivery, so the real one still gets through", () => {
    const bus = new NoticeBus(new RecordingLog());
    const collector = new Collector();
    bus.subscribe(collector);
    const handler = new DeliveryHandler(new GitHubDeliveries([SignedDelivery.SECRET]), new SeenMemory(1000, 10, new ManualClock()), bus);

    assert.equal(handler.handle(SignedDelivery.sign(body, Buffer.from("another secret")), "issues", body), 401);
    assert.equal(handler.handle(SignedDelivery.sign(body), "issues", body), 202);
    assert.equal(handler.handle(SignedDelivery.sign(body), "issues", body), 200);
    assert.equal(collector.received.length, 1);
  });

  it("remembers only a delivery it passed on, so a wrong event name or an unreadable one doesn't keep the real one out", () => {
    const bus = new NoticeBus(new RecordingLog());
    const collector = new Collector();
    bus.subscribe(collector);
    const handler = new DeliveryHandler(new GitHubDeliveries([SignedDelivery.SECRET]), new SeenMemory(1000, 10, new ManualClock()), bus);

    assert.equal(handler.handle(SignedDelivery.sign(body), "ping", body), 202);
    assert.equal(handler.handle(SignedDelivery.sign(body), "workflow_run", body), 400);
    assert.equal(collector.received.length, 0);
    assert.equal(handler.handle(SignedDelivery.sign(body), "issues", body), 202);
    assert.equal(handler.handle(SignedDelivery.sign(body), "issues", body), 200);
    assert.deepEqual(collector.received.map(t => t.issue), [9]);
  });

  it("announces a change of access once, and not as a notice", () => {
    const bus = new NoticeBus(new RecordingLog());
    const collector = new Collector();
    bus.subscribe(collector);
    const handler = new DeliveryHandler(new GitHubDeliveries([SignedDelivery.SECRET]), new SeenMemory(1000, 10, new ManualClock()), bus);
    const change = Buffer.from(JSON.stringify({ action: "privatized", repository: { id: 123 } }));

    assert.equal(handler.handle(SignedDelivery.sign(change), "repository", change), 202);
    assert.equal(handler.handle(SignedDelivery.sign(change), "repository", change), 200);

    assert.deepEqual([collector.changes.length, collector.received.length], [1, 0]);
  });

  it("passes a delivery to the others when one listener breaks, and takes it once", () => {
    const bus = new NoticeBus(new RecordingLog());
    const collector = new Collector();
    bus.subscribe(new BrokenListener());
    bus.subscribe(collector);
    const handler = new DeliveryHandler(new GitHubDeliveries([SignedDelivery.SECRET]), new SeenMemory(1000, 10, new ManualClock()), bus);

    assert.equal(handler.handle(SignedDelivery.sign(body), "issues", body), 202);
    assert.equal(handler.handle(SignedDelivery.sign(body), "issues", body), 200);
    assert.equal(collector.received.length, 1);
  });

  it("doesn't hide an error that isn't the delivery's fault", () => {
    const memory = new SeenMemory(1000, 10, new BrokenClock());
    const handler = new DeliveryHandler(new GitHubDeliveries([SignedDelivery.SECRET]), memory, new NoticeBus(new RecordingLog()));

    assert.throws(() => handler.handle(SignedDelivery.sign(body), "issues", body), { message: "broken" });
  });
});

class BrokenClock implements IClock {
  private reads: number = 0;

  public now(): number {
    if (++this.reads > 1)
      throw new Error("broken");
    return 0;
  }
}
