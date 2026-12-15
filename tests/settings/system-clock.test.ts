/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import assert from "node:assert/strict";

import { describe, it } from "vitest";

import { SystemClock } from "../../src/settings/system-clock.ts";

describe("SystemClock", () => {
  it("tells the time in milliseconds", () => {
    const before = Date.now();
    const now = new SystemClock().now();

    assert.equal(before <= now && now <= Date.now(), true);
  });
});
