/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import assert from "node:assert/strict";

import { afterEach, describe, it, vi } from "vitest";

import { ConsoleLog } from "../../src/settings/console-log.ts";

describe("ConsoleLog", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("writes one line to the standard output", () => {
    const written = vi.spyOn(process.stdout, "write").mockReturnValue(true);

    new ConsoleLog().write("hello");

    assert.deepEqual(written.mock.calls, [["hello\n"]]);
  });
});
