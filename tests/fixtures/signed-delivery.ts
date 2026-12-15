/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { createHmac } from "node:crypto";

export class SignedDelivery {
  public static readonly SECRET: Buffer = Buffer.from("made-up-webhook-secret-of-the-tests", "utf8");

  public static sign(body: Buffer, secret: Buffer = SignedDelivery.SECRET): string {
    return `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`;
  }
}
