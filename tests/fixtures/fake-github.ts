/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";

import "@noldova/context.core";
import type { JsonObject } from "@noldova/context.json";

import { FakeAnswer } from "./fake-answer.ts";

export class FakeGitHub {
  public static readonly APP_ID: string = "42";

  public readonly requests: string[] = [];
  public readonly answers: Map<string, FakeAnswer> = new Map<string, FakeAnswer>();
  public users: ReadonlyMap<string, number> = new Map<string, number>();
  public cutsOff: boolean = false;
  public endless: FakeAnswer | null = null;
  public endlessEnded: Promise<void> = Promise.resolve();
  public installations: readonly JsonObject[] = [{ id: 1, app_id: 42 }, { id: 2, app_id: 42 }];
  public repositories: ReadonlyMap<string, readonly number[]> = new Map<string, readonly number[]>([["1", [11, 12]], ["2", [21]]]);
  public gate: Promise<void> | null = null;
  public waiting: number = 0;
  private readonly server: Server;

  public constructor() {
    this.server = createServer((request, response) => this.receive(request, response));
  }

  public get address(): string {
    const address = this.server.address();
    if (Object.isString(address) || Object.isNull(address))
      throw new Error("The fake GitHub isn't listening.");
    return `http://127.0.0.1:${address.port}`;
  }

  public startAsync(): Promise<void> {
    const { promise, resolve } = Promise.withResolvers<void>();
    this.server.listen(0, "127.0.0.1", () => resolve());
    return promise;
  }

  public stopAsync(): Promise<void> {
    const { promise, resolve } = Promise.withResolvers<void>();
    this.server.close(() => resolve());
    this.server.closeAllConnections();
    return promise;
  }

  private itemsOf(path: string): readonly JsonObject[] {
    if (path === "/user/installations")
      return this.installations;
    const ids = this.repositories.get(String(path.split("/")[3]));
    if (Object.isUndefined(ids))
      throw new Error(`The fake GitHub has nothing at ${path}.`);
    return ids.map(t => ({ id: t }));
  }

  private pour(answer: FakeAnswer, response: ServerResponse): void {
    const { promise, resolve } = Promise.withResolvers<void>();
    this.endlessEnded = promise;
    const pourMore = (): void => {
      while (!response.destroyed && response.write("a".repeat(64 * 1024)));
    };
    response.on("drain", pourMore);
    response.on("close", () => resolve());
    response.writeHead(answer.status, answer.headers);
    pourMore();
  }

  private receive(request: IncomingMessage, response: ServerResponse): void {
    if (Object.isNull(this.gate)) {
      this.answer(request, response);
      return;
    }
    this.waiting++;
    void this.gate.then(() => this.answer(request, response));
  }

  private answer(request: IncomingMessage, response: ServerResponse): void {
    const url = new URL(String(request.url), "http://github");
    this.requests.push(`${request.headers.authorization} ${url.pathname}${url.search}`);
    if (!Object.isNull(this.endless)) {
      this.pour(this.endless, response);
      return;
    }
    const set = this.answers.get(`${url.pathname}${url.search}`) ?? this.answers.get(url.pathname);
    if (!Object.isUndefined(set)) {
      response.writeHead(set.status, set.headers);
      if (this.cutsOff)
        response.write(set.body, () => response.destroy());
      else
        response.end(set.body);
      return;
    }
    if (url.pathname === "/user") {
      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify({ id: this.users.get(String(request.headers.authorization)) ?? 7, login: "octocat" }));
      return;
    }
    const page = Number(url.searchParams.get("page"));
    const size = Number(url.searchParams.get("per_page"));
    const items = this.itemsOf(url.pathname);
    const field = url.pathname === "/user/installations" ? "installations" : "repositories";
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify({ total_count: items.length, [field]: items.slice((page - 1) * size, page * size) }));
  }
}
