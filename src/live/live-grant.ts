/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { LiveReader } from "./live-reader.ts";

export class LiveGrant {
  public readonly reader: LiveReader;
  public readonly close: () => void;

  public constructor(reader: LiveReader, close: () => void) {
    this.reader = reader;
    this.close = close;
  }

  public allows(repository: string): boolean {
    return !this.reader.isEnded && this.reader.readable.ids.has(repository);
  }
}
