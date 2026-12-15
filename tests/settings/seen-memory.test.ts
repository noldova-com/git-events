/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import assert from "node:assert/strict";

import { describe, it } from "vitest";

import { SeenMemory } from "../../src/settings/seen-memory.ts";
import { ManualClock } from "../fixtures/manual-clock.ts";

describe("SeenMemory", () => {
  it("knows a delivery for its span, and forgets older ones as new ones come", () => {
    const clock = new ManualClock();
    const memory = new SeenMemory(1000, 10, clock);

    assert.equal(memory.knows("a"), false);
    memory.remember("a");
    assert.equal(memory.knows("a"), true);
    clock.time += 500;
    memory.remember("b");
    clock.time += 600;
    assert.equal(memory.knows("a"), false);
    assert.equal(memory.knows("b"), true);
    clock.time += 2000;
    memory.remember("c");
    assert.equal(memory.size, 1);
  });

  it("holds no more than its maximum, and drops the oldest first", () => {
    const memory = new SeenMemory(1000, 2, new ManualClock());

    for (const id of ["a", "b", "c"])
      memory.remember(id);

    assert.equal(memory.size, 2);
    assert.deepEqual([memory.knows("a"), memory.knows("b"), memory.knows("c")], [false, true, true]);
  });
});
