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
import { AccessChange } from "../../src/notices/access-change.ts";

describe("AccessChange", () => {
  it("concerns only those who could read the repository, see the installation or are the person, on its own server", () => {
    const readable = new ReadableRepositories("7", new Set(["1"]), new Set(["50"]));

    for (const [own, other] of [[AccessChange.ofRepository("github.com", "1"), AccessChange.ofRepository("github.com", "2")],
      [AccessChange.ofInstallation("github.com", "50"), AccessChange.ofInstallation("github.com", "51")],
      [AccessChange.ofUser("github.com", "7"), AccessChange.ofUser("github.com", "8")]] as const)
      assert.deepEqual([own.affects("github.com", readable), own.affects("ghe.example.com", readable), other.affects("github.com", readable)], [true, false, false]);
  });

  it("doesn't take one kind of id for another", () => {
    const readable = new ReadableRepositories("7", new Set(["1"]), new Set(["50"]));

    assert.deepEqual([AccessChange.ofRepository("github.com", "50"), AccessChange.ofRepository("github.com", "7"), AccessChange.ofInstallation("github.com", "1"),
      AccessChange.ofInstallation("github.com", "7"), AccessChange.ofUser("github.com", "1"), AccessChange.ofUser("github.com", "50")]
      .map(t => t.affects("github.com", readable)), [false, false, false, false, false, false]);
  });
});
