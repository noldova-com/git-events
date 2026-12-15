/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { JsonReader } from "@noldova/context.json";

import type { IRepositoryAccess } from "../../src/interfaces/i-repository-access.ts";
import type { LiveAdmission } from "../../src/live/live-admission.ts";
import { LiveSession } from "../../src/live/live-session.ts";
import { NoticeBus } from "../../src/notices/notice-bus.ts";
import { RelayLimits } from "../../src/settings/relay-limits.ts";
import { RecordingLog } from "./recording-log.ts";
import { RecordingSocket } from "./recording-socket.ts";
import { WatchedAccess } from "./watched-access.ts";

export class LiveApp {
  private static readonly ADDRESS: string = "192.0.2.1";

  private readonly socket: RecordingSocket = new RecordingSocket();
  private readonly access: WatchedAccess;
  private readonly session: LiveSession;

  public constructor(access: IRepositoryAccess, admission: LiveAdmission, token: string, accessTimeout: number = 20_000) {
    this.access = new WatchedAccess(access);
    admission.enter(LiveApp.ADDRESS);
    this.session = new LiveSession(this.socket, new NoticeBus(new RecordingLog()), new Map<string, IRepositoryAccess>([[access.server, this.access]]),
      new RelayLimits({ accessTimeout }), admission, LiveApp.ADDRESS);
    this.session.start();
    this.session.message(JSON.stringify({ authenticate: { v: 1, server: access.server, token } }));
  }

  public get closing(): string {
    return this.socket.closes.map(t => t.slice(0, 4)).join();
  }

  public async checkedAsync(): Promise<this> {
    await this.access.ended;
    await new Promise(t => setImmediate(t));
    return this;
  }

  public grants(server: string, repositories: readonly string[]): string {
    if (this.socket.sent.length === 0)
      return "";
    this.session.message(JSON.stringify({ subscribe: { server, repositories } }));
    return JsonReader.parse(String(this.socket.sent.at(-1))).readObject("subscribed").readStringArray("repositories").join();
  }

  public leave(): void {
    this.session.closed();
  }
}
