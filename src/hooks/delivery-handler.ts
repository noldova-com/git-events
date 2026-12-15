/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { JsonException } from "@noldova/context.json";

import type { SeenMemory } from "../settings/seen-memory.ts";
import { AccessChange } from "../notices/access-change.ts";
import type { NoticeBus } from "../notices/notice-bus.ts";
import type { GitHubDeliveries } from "./github-deliveries.ts";

export class DeliveryHandler {
  private static readonly KNOWN: number = 200;
  private static readonly TAKEN: number = 202;
  private static readonly UNREADABLE: number = 400;
  private static readonly FORGED: number = 401;

  private readonly deliveries: GitHubDeliveries;
  private readonly memory: SeenMemory;
  private readonly bus: NoticeBus;

  public constructor(deliveries: GitHubDeliveries, memory: SeenMemory, bus: NoticeBus) {
    this.deliveries = deliveries;
    this.memory = memory;
    this.bus = bus;
  }

  public handle(signature: string, event: string | undefined, body: Buffer): number {
    const digest = this.deliveries.verify(signature, body);
    if (Object.isNull(digest))
      return DeliveryHandler.FORGED;
    if (this.memory.knows(digest))
      return DeliveryHandler.KNOWN;
    try {
      const notice = this.deliveries.read(event, body);
      if (!Object.isNull(notice)) {
        this.memory.remember(digest);
        if (notice instanceof AccessChange)
          this.bus.announce(notice);
        else
          this.bus.publish(notice);
      }
      return DeliveryHandler.TAKEN;
    }
    catch (error) {
      if (!(error instanceof JsonException))
        throw error;
      return DeliveryHandler.UNREADABLE;
    }
  }
}
