/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import assert from "node:assert/strict";

import { describe, it } from "vitest";

import { RelayLimits } from "../../src/settings/relay-limits.ts";

describe("RelayLimits", () => {
  it("uses its default limits", () => {
    assert.deepEqual({ ...new RelayLimits() }, { authenticationTimeout: 10_000, pingInterval: 30_000, accessTimeout: 30_000, connectionTime: 3_600_000,
      bodyTime: 5000, reportTime: 600_000, maximumSubscriptions: 1000, maximumMessages: 100, maximumConnections: 5000, maximumStrangers: 500,
      maximumPerAddress: 100, maximumStrangersPerAddress: 20, maximumPerUser: 20, maximumChecks: 20, maximumChecksPerAddress: 5, maximumHeldIds: 2_000_000,
      maximumRequests: 1000 });
  });

  it("takes each limit it is given, and leaves the others", () => {
    for (const name of Object.keys(new RelayLimits())) {
      const limits = new RelayLimits({ [name]: 0 });
      assert.deepEqual(Object.entries(limits).filter(([, t]) => t === 0).map(([t]) => t), [name]);
    }
  });
});
