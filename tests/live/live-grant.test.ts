/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import assert from "node:assert/strict";

import { describe, it } from "vitest";

import { ReadableRepositories } from "../../src/access/readable-repositories.ts";
import { LiveGrant } from "../../src/live/live-grant.ts";
import { LiveReader } from "../../src/live/live-reader.ts";

describe("LiveGrant", () => {
  it("allows what its reader's list holds, and nothing once the reader ended", () => {
    const reader = new LiveReader("github.com t", "github.com 7", new ReadableRepositories("7", new Set(["1"]), new Set(["50"])), "f");
    const grant = new LiveGrant(reader, () => assert.fail("The grant closed by itself."));

    assert.deepEqual([grant.allows("1"), grant.allows("2"), grant.allows("50")], [true, false, false]);
    reader.isEnded = true;
    assert.equal(grant.allows("1"), false);
  });
});
