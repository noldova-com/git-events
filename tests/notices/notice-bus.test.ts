/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import assert from "node:assert/strict";

import { describe, it } from "vitest";

import { AccessChange } from "../../src/notices/access-change.ts";
import { HostNotice } from "../../src/notices/host-notice.ts";
import { NoticeBus } from "../../src/notices/notice-bus.ts";
import { NoticeKind } from "../../src/notices/notice-kind.ts";
import { BrokenListener } from "../fixtures/broken-listener.ts";
import { Collector } from "../fixtures/collector.ts";
import { RecordingLog } from "../fixtures/recording-log.ts";

describe("NoticeBus", () => {
  it("passes each notice to every subscribed listener until it unsubscribes", () => {
    const bus = new NoticeBus(new RecordingLog());
    const first = new Collector();
    const second = new Collector();
    const notice = new HostNotice("github.com", "1", NoticeKind.PullRequest, 2, "c");

    bus.subscribe(first);
    bus.subscribe(second);
    bus.publish(notice);
    bus.unsubscribe(first);
    bus.publish(notice);

    assert.equal(first.received.length, 1);
    assert.equal(second.received.length, 2);
    assert.equal(bus.size, 1);
  });

  it("drops and closes a listener that breaks, still passes the notice to the others, and logs nothing of the error", () => {
    const log = new RecordingLog();
    const bus = new NoticeBus(log);
    const broken = new BrokenListener();
    const collector = new Collector();
    const notice = new HostNotice("github.com", "1", NoticeKind.PullRequest, 2, "c");

    bus.subscribe(broken);
    bus.subscribe(collector);
    bus.publish(notice);
    bus.publish(notice);

    assert.equal(broken.failures, 1);
    assert.equal(collector.received.length, 2);
    assert.equal(bus.size, 1);
    assert.deepEqual(log.lines, ["A connection failed and was closed."]);
  });

  it("still passes a notice and a change of access to the others when a listener breaks, its closing breaks and the log breaks", () => {
    const bus = new NoticeBus({ write: () => {
      throw new Error("broken log");
    } });
    const notice = new HostNotice("github.com", "1", NoticeKind.PullRequest, 2, "c");
    const change = AccessChange.ofRepository("github.com", "1");
    const broken = [new BrokenListener(true), new BrokenListener(true)];
    const collector = new Collector();

    for (const [index, tell] of [(): void => bus.publish(notice), (): void => bus.announce(change)].entries()) {
      bus.subscribe(broken[index] ?? collector);
      bus.subscribe(collector);
      tell();
      bus.unsubscribe(collector);
    }

    assert.deepEqual(broken.map(t => t.failures), [1, 1]);
    assert.deepEqual([collector.received, collector.changes], [[notice], [change]]);
    assert.equal(bus.size, 0);
  });
});
