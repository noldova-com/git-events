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
import { DeliveryBody } from "../../src/hooks/delivery-body.ts";

describe("DeliveryBody", () => {
  const block = 64 * 1024;

  it("joins its chunks, holds room for the memory it uses and gives the room back once", () => {
    const room = new BodyRoom(4 * block);
    const body = new DeliveryBody(room, "a", 3 * block);

    body.add(Buffer.from("abc"));
    assert.equal(room.held, block);
    body.add(Buffer.from("de"));
    assert.equal(body.read().toString(), "abcde");
    assert.equal(room.held, block);
    body.add(Buffer.alloc(block, "x"));
    assert.equal(room.held, 2 * block);
    assert.equal(body.read().toString(), `abcde${"x".repeat(block)}`);

    assert.equal(body.refusal, null);
    body.release();
    body.release();
    assert.equal(room.held, 0);
  });

  it("uses one buffer however small the chunks are, and never more than its limit", () => {
    const room = new BodyRoom(4 * block);
    const body = new DeliveryBody(room, "a", 1000);

    for (let index = 0; index < 1000; index++)
      body.add(Buffer.from("a"));

    assert.equal(room.held, 1000);
    assert.equal(body.read().toString(), "a".repeat(1000));
  });

  it("refuses a body over its limit, gives the room back at once and takes nothing more", () => {
    const room = new BodyRoom(100);
    const body = new DeliveryBody(room, "a", 4);

    body.add(Buffer.from("abc"));
    body.add(Buffer.from("de"));
    body.add(Buffer.from("f"));

    assert.equal(body.refusal, 413);
    assert.equal(body.read().length, 0);
    assert.equal(room.held, 0);
  });

  it("takes nothing more once its time is up, and gives its room back", () => {
    const room = new BodyRoom(100);
    const body = new DeliveryBody(room, "a", 100);

    body.add(Buffer.from("abc"));
    body.expire();
    body.add(Buffer.from("de"));

    assert.deepEqual([body.refusal, body.read().length, room.held], [408, 0, 0]);
  });

  it("refuses a body when the bodies being read fill the room, and takes one again once there is room", () => {
    const room = new BodyRoom(6);
    const first = new DeliveryBody(room, "a", 6);
    const second = new DeliveryBody(room, "a", 6);
    const third = new DeliveryBody(room, "a", 6);

    first.add(Buffer.from("abcd"));
    second.add(Buffer.from("efg"));
    assert.equal(second.refusal, 503);
    assert.equal(room.held, 6);
    first.release();
    third.add(Buffer.from("hijklm"));
    assert.equal(third.refusal, null);
  });

  it("refuses a body over what its address may hold, while another address still has room", () => {
    const room = new BodyRoom(8, 4);
    const first = new DeliveryBody(room, "a", 4);
    const second = new DeliveryBody(room, "a", 4);
    const other = new DeliveryBody(room, "b", 4);

    first.add(Buffer.from("abcd"));
    second.add(Buffer.from("e"));
    other.add(Buffer.from("f"));

    assert.deepEqual([first.refusal, second.refusal, other.refusal], [null, 503, null]);
    first.release();
    other.release();
    assert.equal(room.held, 0);
  });
});
