/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import assert from "node:assert/strict";

import { describe, it } from "vitest";

import { BodyRoom } from "../../src/hooks/body-room.ts";

describe("BodyRoom", () => {
  it("refuses what passes its total, takes nothing for it, and has room again after a release", () => {
    const room = new BodyRoom(10);

    assert.deepEqual([room.take("a", 6), room.take("b", 5), room.take("b", 4), room.held], [true, false, true, 10]);
    room.release("a", 6);
    assert.deepEqual([room.held, room.take("b", 6), room.held], [4, true, 10]);
  });

  it("lets no address take more than its own part, and leaves the rest to the others", () => {
    const room = new BodyRoom(10, 6);

    assert.deepEqual([room.take("a", 6), room.take("a", 1), room.held, room.take("b", 4)], [true, false, 6, true]);
  });
});
