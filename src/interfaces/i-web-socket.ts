/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export interface IWebSocket {
  send(text: string): void;
  ping(): void;
  close(code: number, reason: string): void;
}
