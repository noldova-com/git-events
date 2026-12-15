/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { GitHubAccess } from "./access/github-access.ts";
import { BodyRoom } from "./hooks/body-room.ts";
import { DeliveryHandler } from "./hooks/delivery-handler.ts";
import { GitHubDeliveries } from "./hooks/github-deliveries.ts";
import type { IRepositoryAccess } from "./interfaces/i-repository-access.ts";
import { NoticeBus } from "./notices/notice-bus.ts";
import { Resources } from "./resources.ts";
import { RelayServer } from "./server/relay-server.ts";
import { ConsoleLog } from "./settings/console-log.ts";
import { RelayLimits } from "./settings/relay-limits.ts";
import { RelaySettings } from "./settings/relay-settings.ts";
import { RelayTally } from "./settings/relay-tally.ts";
import { SeenMemory } from "./settings/seen-memory.ts";
import { SystemClock } from "./settings/system-clock.ts";

export class Relay {
  public static async startAsync(environment: NodeJS.ProcessEnv, githubApi: string): Promise<void> {
    const settings = RelaySettings.read(environment);
    const access = new GitHubAccess(settings.githubAppId, Resources.githubServer, githubApi);
    const log = new ConsoleLog();
    const bus = new NoticeBus(log);
    const clock = new SystemClock();
    const handler = new DeliveryHandler(new GitHubDeliveries(settings.githubWebhookSecrets),
      new SeenMemory(Resources.deliveryMemory, Resources.maximumRemembered, clock), bus);
    const server = new RelayServer(handler, settings.githubAppId, new BodyRoom(Resources.maximumHeldBodies, Resources.maximumHeldByAddress), bus,
      new Map<string, IRepositoryAccess>([[access.server, access]]), new RelayLimits(), clock, new RelayTally(log), settings.addressHeader, settings.version);
    await server.listenAsync(settings.port, "0.0.0.0");
    process.once("SIGTERM", () => void server.closeAsync());
    process.once("SIGINT", () => void server.closeAsync());
    log.write(`${Resources.listening}${server.port}.`);
  }
}
