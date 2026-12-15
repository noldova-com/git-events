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
import { LiveReader } from "../../src/live/live-reader.ts";

describe("LiveReader", () => {
  it("starts open, with the list it was given and no connection", () => {
    const readable = new ReadableRepositories("7", new Set(["1"]), new Set(["50"]));
    const reader = new LiveReader("github.com t", "github.com 7", readable, "f");

    assert.deepEqual([reader.key, reader.person, reader.fingerprint, reader.grants.size, reader.isEnded], ["github.com t", "github.com 7", "f", 0, false]);
    assert.equal(reader.readable, readable);
  });
});
