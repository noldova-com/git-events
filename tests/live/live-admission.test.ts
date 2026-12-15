/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import assert from "node:assert/strict";

import "@noldova/context.core";
import { describe, it } from "vitest";

import { ReadableRepositories } from "../../src/access/readable-repositories.ts";
import { LiveAdmission } from "../../src/live/live-admission.ts";
import { RelayLimits } from "../../src/settings/relay-limits.ts";
import { CheckedConnection } from "../fixtures/checked-connection.ts";
import { ManualClock } from "../fixtures/manual-clock.ts";

describe("LiveAdmission", () => {
  const none = new ReadableRepositories("7", new Set(), new Set());

  it("refuses a connection past the total, the strangers' total or either number of its address, and takes nothing for it", () => {
    for (const limits of [new RelayLimits({ maximumConnections: 1 }), new RelayLimits({ maximumStrangers: 1 })]) {
      const admission = new LiveAdmission(limits, new ManualClock());
      assert.deepEqual([admission.enter("a"), admission.enter("b"), admission.enter("b")], [true, false, false]);
      admission.settle("a");
      admission.leave("a");
      assert.equal(admission.enter("b"), true);
    }
    for (const limits of [new RelayLimits({ maximumPerAddress: 1 }), new RelayLimits({ maximumStrangersPerAddress: 1 })]) {
      const admission = new LiveAdmission(limits, new ManualClock());
      assert.deepEqual([admission.enter("a"), admission.enter("a"), admission.enter("b")], [true, false, true]);
      admission.settle("a");
      admission.leave("a");
      assert.equal(admission.enter("a"), true);
    }
  });

  it("gives a stranger's place to another once it has signed in, and keeps its place among the connections", () => {
    const admission = new LiveAdmission(new RelayLimits({ maximumConnections: 2, maximumStrangers: 1 }), new ManualClock());

    assert.equal(admission.enter("a"), true);
    admission.settle("a");
    assert.equal(admission.enter("a"), true);
    admission.settle("a");
    assert.equal(admission.enter("a"), false);
  });

  it("runs only so many checks for one address, and others still get theirs", () => {
    const admission = new LiveAdmission(new RelayLimits({ maximumChecks: 2, maximumChecksPerAddress: 1 }), new ManualClock());
    const first = admission.startCheck("a", "github.com", "t");
    assert.ok(!Object.isNull(first));

    assert.deepEqual(["a", "b", "c"].map(t => !Object.isNull(admission.startCheck(t, "github.com", "t"))), [false, true, false]);
    admission.endCheck(first);
    assert.equal(!Object.isNull(admission.startCheck("c", "github.com", "t")), true);
  });

  it("holds one list for a token's connections, counts installations too, and never holds more than its total", () => {
    const admission = new LiveAdmission(new RelayLimits({ maximumHeldIds: 5 }), new ManualClock());
    const first = CheckedConnection.joined(admission, CheckedConnection.readableOf("7", ["1", "2"]));
    const second = CheckedConnection.joined(admission, CheckedConnection.readableOf("7", ["2", "1"]));
    assert.deepEqual([first.allowed, second.allowed, first.closes, admission.heldIds], ["1,2", "1,2", 0, 3]);

    assert.equal(CheckedConnection.joined(admission, CheckedConnection.readableOf("8", ["1", "2"]), "u").allowed, "1013");
    assert.equal(admission.heldIds, 3);
    const third = CheckedConnection.joined(admission, CheckedConnection.readableOf("9", ["1"]), "v");
    assert.equal(admission.heldIds, 5);
    first.leave();
    assert.equal(admission.heldIds, 5);
    second.leave();
    third.leave();
    assert.equal(admission.heldIds, 0);
  });

  it("ends a token's older connections at once when a newer check finds anything else, and keeps the newer one", () => {
    for (const [before, after, allowed] of [[["1", "2"], ["2"], "2"], [["1"], ["1", "2"], "1,2"], [["1"], ["2"], "2"]] as const) {
      const admission = new LiveAdmission(new RelayLimits(), new ManualClock());
      const older = [CheckedConnection.joined(admission, CheckedConnection.readableOf("7", before)), CheckedConnection.joined(admission, CheckedConnection.readableOf("7", before))];

      const newer = CheckedConnection.joined(admission, CheckedConnection.readableOf("7", after));

      assert.deepEqual(older.map(t => [t.allowed, t.closes]), [["", 1], ["", 1]]);
      assert.deepEqual([newer.allowed, newer.closes, admission.heldIds], [allowed, 0, after.length + 1]);
      for (const connection of [...older, newer])
        connection.leave();
      assert.equal(admission.heldIds, 0);
    }
  });

  it("ends a token's older connections when a check finds another installation with the same repositories", () => {
    const admission = new LiveAdmission(new RelayLimits(), new ManualClock());
    const older = CheckedConnection.joined(admission, CheckedConnection.readableOf("7", ["1"]));

    CheckedConnection.joined(admission, new ReadableRepositories("7", new Set(["1"]), new Set(["51"])));

    assert.deepEqual([older.allowed, older.closes], ["", 1]);
  });

  it("trusts neither of two checks of a token that ran at the same time and differ, whichever ends last", () => {
    for (const [quickIds, slowIds] of [[["2"], ["1", "2"]], [["1", "2"], ["2"]], [["1", "2"], ["2", "3"]]] as const) {
      const admission = new LiveAdmission(new RelayLimits(), new ManualClock());
      const [slow, quick] = [new CheckedConnection(admission), new CheckedConnection(admission)];
      quick.find(CheckedConnection.readableOf("7", quickIds));
      slow.find(CheckedConnection.readableOf("7", slowIds));

      assert.deepEqual([quick.allowed, quick.closes, slow.allowed, admission.heldIds], ["", 1, "4003", 0]);
    }
  });

  it("takes the first of a token's checks that ran at the same time, and closes the others even when they found the same", () => {
    const admission = new LiveAdmission(new RelayLimits(), new ManualClock());
    const connections = [new CheckedConnection(admission), new CheckedConnection(admission), new CheckedConnection(admission)];

    for (const connection of connections)
      connection.find(CheckedConnection.readableOf("7", ["1"]));

    assert.deepEqual(connections.map(t => [t.allowed, t.closes]), [["1", 0], ["4003", 0], ["4003", 0]]);
    assert.equal(admission.heldIds, 2);
  });

  it("doesn't let an older check restore what a newer one denied, also when no connection of the token was open or is open still", () => {
    const wide = CheckedConnection.readableOf("7", ["1", "2"]);
    for (const deny of [(t: CheckedConnection) => t.find(none), (t: CheckedConnection) => t.refuse(), (t: CheckedConnection) => {
      t.find(CheckedConnection.readableOf("7", ["2"])).leave();
    }]) {
      const admission = new LiveAdmission(new RelayLimits(), new ManualClock());
      const [slow, slower, quick] = [new CheckedConnection(admission), new CheckedConnection(admission), new CheckedConnection(admission)];

      deny(quick);

      assert.equal(admission.heldIds, 0);
      assert.deepEqual([slow.find(wide).allowed, slower.find(wide).allowed, admission.heldIds], ["4003", "4003", 0]);
      assert.equal(CheckedConnection.joined(admission, wide).allowed, "1,2");
    }
  });

  it("ends a token's connections when the server refuses it or it sees no installation, and leaves another token's alone", () => {
    for (const isRefused of [true, false]) {
      const admission = new LiveAdmission(new RelayLimits(), new ManualClock());
      const own = CheckedConnection.joined(admission, CheckedConnection.readableOf("7", ["1"]));
      const other = CheckedConnection.joined(admission, CheckedConnection.readableOf("7", ["1"]), "u");
      const [waiting, denied] = [new CheckedConnection(admission, "u"), new CheckedConnection(admission)];

      if (isRefused)
        denied.refuse();
      else
        assert.equal(denied.find(none).allowed, "4004");

      assert.deepEqual([own.allowed, own.closes, other.allowed, other.closes], ["", 1, "1", 0]);
      assert.equal(waiting.find(CheckedConnection.readableOf("7", ["1"])).allowed, "1");
      assert.deepEqual([admission.heldIds, admission.isRefused("github.com", "t")], [2, isRefused]);
    }
  });

  it("applies what a check found also when there is no room for its connection, and holds nothing for it", () => {
    for (const [limits, held] of [[new RelayLimits({ maximumPerUser: 1 }), 0], [new RelayLimits({ maximumHeldIds: 3 }), 0]] as const) {
      const admission = new LiveAdmission(limits, new ManualClock());
      const older = CheckedConnection.joined(admission, CheckedConnection.readableOf("7", ["1", "2"]));
      const slow = new CheckedConnection(admission);

      const newer = CheckedConnection.joined(admission, CheckedConnection.readableOf("7", ["1", "2", "3"]));

      assert.deepEqual([newer.allowed, older.allowed, older.closes, admission.heldIds], ["1013", "", 1, held]);
      assert.equal(slow.find(CheckedConnection.readableOf("7", ["1", "2"])).allowed, "4003");
      older.leave();
      assert.equal(CheckedConnection.joined(admission, CheckedConnection.readableOf("7", ["1"])).allowed, "1");
    }
  });

  it("forgets a refused token after its time, and knows it only for the server that refused it", () => {
    const clock = new ManualClock();
    const admission = new LiveAdmission(new RelayLimits(), clock);

    new CheckedConnection(admission).refuse();
    assert.deepEqual([["github.com", "t"], ["github.com", "u"], ["ghe.example.com", "t"]].map(([t = "", u = ""]) => admission.isRefused(t, u)), [true, false, false]);
    clock.time += 10 * 60 * 1000;
    assert.equal(admission.isRefused("github.com", "t"), false);
  });

  it("keeps two tokens of one person apart, whichever is checked last, and counts their connections together", () => {
    const [narrow, wide] = [CheckedConnection.readableOf("7", ["1"]), CheckedConnection.readableOf("7", ["1", "2"])];
    for (const isNarrowFirst of [true, false]) {
      const admission = new LiveAdmission(new RelayLimits({ maximumPerUser: 2 }), new ManualClock());
      const connections = [isNarrowFirst, !isNarrowFirst].map(t => t ? CheckedConnection.joined(admission, narrow, "narrow") : CheckedConnection.joined(admission, wide, "wide"));

      assert.deepEqual(connections.map(t => [t.allowed, t.closes]), isNarrowFirst ? [["1", 0], ["1,2", 0]] : [["1,2", 0], ["1", 0]]);
      assert.equal(CheckedConnection.joined(admission, narrow, "third").allowed, "1013");
      for (const connection of connections)
        connection.leave();
      assert.deepEqual([admission.heldIds, CheckedConnection.joined(admission, narrow, "third").allowed], [0, "1"]);
    }
  });
});
