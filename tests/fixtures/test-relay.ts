/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */


import { Relay } from "../../src/relay.ts";

await Relay.startAsync(process.env, String(process.argv[2]));
