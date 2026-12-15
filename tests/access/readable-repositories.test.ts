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

describe("ReadableRepositories", () => {
  it("counts the ids of its repositories and of its installations", () => {
    assert.equal(new ReadableRepositories("7", new Set(["1", "2"]), new Set(["50"])).size, 3);
  });

  it("has one fingerprint for the same content in any order, and another for any other person, repository or installation", () => {
    const fingerprint = new ReadableRepositories("7", new Set(["1", "2"]), new Set(["50", "51"])).fingerprint();

    assert.equal(new ReadableRepositories("7", new Set(["2", "1"]), new Set(["51", "50"])).fingerprint(), fingerprint);
    for (const other of [new ReadableRepositories("8", new Set(["1", "2"]), new Set(["50", "51"])), new ReadableRepositories("7", new Set(["1"]), new Set(["50", "51"])),
      new ReadableRepositories("7", new Set(["1", "2"]), new Set(["50"])), new ReadableRepositories("7", new Set(["1", "2", "51"]), new Set(["50"])),
      new ReadableRepositories("7", new Set(["12"]), new Set(["50", "51"]))])
      assert.notEqual(other.fingerprint(), fingerprint);
  });
});
