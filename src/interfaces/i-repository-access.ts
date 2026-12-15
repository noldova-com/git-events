/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { ReadableRepositories } from "../access/readable-repositories.ts";

export interface IRepositoryAccess {
  readonly server: string;
  readableAsync(token: string, signal: AbortSignal): Promise<ReadableRepositories>;
}
