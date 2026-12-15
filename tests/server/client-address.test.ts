/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import assert from "node:assert/strict";
import { IncomingMessage } from "node:http";
import { Socket } from "node:net";

import "@noldova/context.core";
import { describe, it } from "vitest";

import { ClientAddress } from "../../src/server/client-address.ts";

class Named {
  public static of(value: string | undefined): string | null {
    const request = new IncomingMessage(new Socket());
    if (!Object.isUndefined(value))
      request.headers["x-forwarded-for"] = value;
    return ClientAddress.of(request, "x-forwarded-for");
  }
}

describe("ClientAddress", () => {
  it("takes the last address, which the proxy added, and not one the client sent itself", () => {
    assert.equal(Named.of("192.0.2.1"), "192.0.2.1");
    assert.equal(Named.of("198.51.100.9, 192.0.2.1"), "192.0.2.1");
    assert.equal(Named.of("::ffff:192.0.2.1"), "192.0.2.1");
  });

  it("counts an IPv6 network as one address, however it is written", () => {
    for (const address of ["2001:db8:1:2::1", "2001:0DB8:0001:0002:ffff:ffff:ffff:ffff", "2001:db8:1:2:3:4:5:6"])
      assert.equal(Named.of(address), "2001:db8:1:2");
    assert.equal(Named.of("2001:db8::1"), "2001:db8:0:0");
    assert.equal(Named.of("::1"), "0:0:0:0");
    assert.equal(Named.of("fe80::1%eth0"), "fe80:0:0:0");
  });

  it("finds none in a request that names no address, or whose last entry isn't one", () => {
    for (const value of [undefined, "", "unknown", "192.0.2.1:80", "192.0.2.1, "])
      assert.equal(Named.of(value), null);
  });
});
