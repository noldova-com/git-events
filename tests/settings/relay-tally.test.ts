/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import assert from "node:assert/strict";

import { describe, it } from "vitest";

import { RelayTally } from "../../src/settings/relay-tally.ts";
import { Shares } from "../../src/settings/shares.ts";
import { RecordingLog } from "../fixtures/recording-log.ts";

describe("RelayTally", () => {
  it("writes each count since its last report, and nothing when nothing happened", () => {
    const log = new RecordingLog();
    const tally = new RelayTally(log);

    tally.report();
    tally.count("deliveries", 202);
    tally.count("deliveries", 202);
    tally.count("upgrades", 503);
    tally.report();
    tally.report();
    tally.count("deliveries", 401);
    tally.report();

    assert.deepEqual(log.lines, ["Since the last report: deliveries 202: 2, upgrades 503: 1.", "Since the last report: deliveries 401: 1."]);
  });
});

describe("Shares", () => {
  it("gives each key its own share, and forgets a key that holds nothing", () => {
    const shares = new Shares(3);

    assert.deepEqual([shares.take("a", 2), shares.take("a", 2), shares.take("a"), shares.take("b", 3)], [true, false, true, true]);
    shares.release("a");
    assert.equal(shares.size, 2);
    shares.release("a", 2);
    assert.equal(shares.size, 1);
  });
});
