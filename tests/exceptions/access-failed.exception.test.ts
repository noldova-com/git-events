/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import assert from "node:assert/strict";

import { Exception, ExceptionOptions } from "@noldova/context.exceptions";
import { describe, it } from "vitest";

import { AccessFailedException } from "../../src/exceptions/access-failed.exception.ts";

describe("AccessFailedException", () => {
  it("carries its name, its message and its cause", () => {
    const cause = new Error("The address didn't answer.");
    const exception = new AccessFailedException("The access wasn't read.", new ExceptionOptions(cause));

    assert.equal(exception instanceof Exception, true);
    assert.equal(exception.name, "AccessFailedException");
    assert.equal(exception.message, "The access wasn't read.");
    assert.equal(exception.cause, cause);
  });
});
