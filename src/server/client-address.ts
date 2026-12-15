/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IncomingMessage } from "node:http";
import { isIPv4, isIPv6 } from "node:net";

export class ClientAddress {
  private static readonly MAPPED: RegExp = /^::ffff:([0-9.]+)$/iu;
  private static readonly GROUPS: number = 8;
  private static readonly NETWORK_GROUPS: number = 4;

  public static of(request: IncomingMessage, header: string): string | null {
    const entries = String(request.headers[header]).split(",");
    const text = String(entries.at(-1)).trim();
    const address = ClientAddress.MAPPED.exec(text)?.[1] ?? text;
    if (isIPv4(address))
      return address;
    return isIPv6(address) ? ClientAddress.networkOf(address) : null;
  }

  private static networkOf(address: string): string {
    const halves = address.replace(/%.*$/u, "").split("::").map(t => t.split(":").filter(u => u !== ""));
    const [first = [], last = []] = halves;
    const missing = Math.max(0, ClientAddress.GROUPS - first.length - last.length);
    return [...first, ...Array.from({ length: missing }, () => "0"), ...last].slice(0, ClientAddress.NETWORK_GROUPS)
      .map(t => Number.parseInt(t, 16).toString(16)).join(":");
  }
}
