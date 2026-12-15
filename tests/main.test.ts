/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import assert from "node:assert/strict";

import { describe, it } from "vitest";

import { RelaySettings } from "../src/settings/relay-settings.ts";
import { RunningRelay } from "./fixtures/running-relay.ts";

describe("main", () => {
  it("starts as the image starts it, and takes no other address for GitHub from its settings", async () => {
    const relay = new RunningRelay(null);
    const health = await fetch(`http://127.0.0.1:${await relay.portAsync()}/health`);
    await relay.stopAsync();

    assert.deepEqual([health.status, await health.json()], [200, { version: "0.0.0-dev", protocols: [1] }]);
    assert.equal(Object.values(RelaySettings).some(t => String(t).endsWith("_API")), false);
  });
});
