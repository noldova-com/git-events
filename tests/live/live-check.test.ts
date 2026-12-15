/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import assert from "node:assert/strict";

import { describe, it } from "vitest";

import { LiveCheck } from "../../src/live/live-check.ts";

describe("LiveCheck", () => {
  it("starts as the newest check of its token, and without an end", () => {
    const check = new LiveCheck("192.0.2.1", "github.com t");

    assert.deepEqual([check.address, check.key, check.isOvertaken, check.isSettled], ["192.0.2.1", "github.com t", false, false]);
  });
});
