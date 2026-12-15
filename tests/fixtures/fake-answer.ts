/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { OutgoingHttpHeaders } from "node:http";

export class FakeAnswer {
  public readonly status: number;
  public readonly headers: OutgoingHttpHeaders;
  public readonly body: string;

  public constructor(status: number, headers: OutgoingHttpHeaders = {}, body: string = "{}") {
    this.status = status;
    this.headers = headers;
    this.body = body;
  }
}
