/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import assert from "node:assert/strict";

import { describe, it } from "vitest";

import { Shares } from "../../src/settings/shares.ts";

describe("Shares", () => {
  it("gives each key up to its maximum, and takes nothing for a refused one", () => {
    const shares = new Shares(3);

    assert.deepEqual([shares.take("a", 2), shares.take("a", 2), shares.take("a"), shares.take("a"), shares.take("b", 3)], [true, false, true, false, true]);
  });

  it("forgets a key that gave everything back, so old keys don't fill the memory", () => {
    const shares = new Shares(3);
    shares.take("a", 2);
    shares.take("b");

    shares.release("a");
    assert.equal(shares.size, 2);
    shares.release("a");
    shares.release("b");
    assert.deepEqual([shares.size, shares.take("a", 3)], [0, true]);
  });
});
