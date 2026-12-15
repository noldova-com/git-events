/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import assert from "node:assert/strict";

import { describe, it } from "vitest";

import { LiveRefusal } from "../../src/live/live-refusal.ts";

describe("LiveRefusal", () => {
  it("closes with the code the app acts on", () => {
    assert.deepEqual([LiveRefusal.notInstalled, LiveRefusal.overtaken, LiveRefusal.noRoom].map(t => t.code), [4004, 4003, 1013]);
    assert.equal(new Set([LiveRefusal.notInstalled, LiveRefusal.overtaken, LiveRefusal.noRoom].map(t => t.reason)).size, 3);
  });
});
