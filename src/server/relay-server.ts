/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { type Duplex, finished } from "node:stream";
import "@noldova/context.core";
import { WebSocketServer } from "ws";

import type { BodyRoom } from "../hooks/body-room.ts";
import { DeliveryBody } from "../hooks/delivery-body.ts";
import type { DeliveryHandler } from "../hooks/delivery-handler.ts";
import { GitHubDeliveries } from "../hooks/github-deliveries.ts";
import type { IClock } from "../interfaces/i-clock.ts";
import type { IRepositoryAccess } from "../interfaces/i-repository-access.ts";
import { LiveAdmission } from "../live/live-admission.ts";
import { LiveSession } from "../live/live-session.ts";
import { LiveSocket } from "../live/live-socket.ts";
import type { NoticeBus } from "../notices/notice-bus.ts";
import { Resources } from "../resources.ts";
import type { RelayLimits } from "../settings/relay-limits.ts";
import type { RelayTally } from "../settings/relay-tally.ts";
import { ClientAddress } from "./client-address.ts";

export class RelayServer {
  private readonly server: Server;
  private readonly webSockets: WebSocketServer;
  private readonly handler: DeliveryHandler;
  private readonly hookPath: string;
  private readonly room: BodyRoom;
  private readonly bus: NoticeBus;
  private readonly accesses: ReadonlyMap<string, IRepositoryAccess>;
  private readonly limits: RelayLimits;
  private readonly admission: LiveAdmission;
  private readonly tally: RelayTally;
  private readonly addressHeader: string;
  private readonly version: string;
  private reportTimer: NodeJS.Timeout | undefined;

  public constructor(handler: DeliveryHandler, githubAppId: string, room: BodyRoom, bus: NoticeBus,
    accesses: ReadonlyMap<string, IRepositoryAccess>, limits: RelayLimits, clock: IClock, tally: RelayTally, addressHeader: string,
    version: string) {
    this.handler = handler;
    this.hookPath = `${Resources.githubHookPrefix}${githubAppId}`;
    this.room = room;
    this.bus = bus;
    this.accesses = accesses;
    this.limits = limits;
    this.admission = new LiveAdmission(limits, clock);
    this.tally = tally;
    this.addressHeader = addressHeader;
    this.version = version;
    this.webSockets = new WebSocketServer({ noServer: true, maxPayload: Resources.maximumMessage });
    this.server = createServer({ headersTimeout: Resources.headersTimeout, requestTimeout: Resources.requestTimeout },
      (request, response) => this.request(request, response));
    this.server.maxConnections = limits.maximumConnections + limits.maximumRequests;
    this.server.on("upgrade", (request: IncomingMessage, socket: Duplex, head: Buffer) => this.upgrade(request, socket, head));
  }

  public get connections(): number {
    return this.webSockets.clients.size;
  }

  public get port(): number {
    const address = this.server.address();
    return Object.isString(address) || Object.isNull(address) ? 0 : address.port;
  }

  public listenAsync(port: number, host: string): Promise<void> {
    const { promise, resolve, reject } = Promise.withResolvers<void>();
    this.reportTimer = setInterval(() => this.tally.report(), this.limits.reportTime);
    this.server.once("error", error => {
      clearInterval(this.reportTimer);
      reject(error);
    });
    this.server.listen(port, host, () => resolve());
    return promise;
  }

  public async closeAsync(): Promise<void> {
    clearInterval(this.reportTimer);
    const stopped = Promise.withResolvers<void>();
    const left = Promise.withResolvers<void>();
    this.server.close(() => stopped.resolve());
    this.server.closeAllConnections();
    this.webSockets.close(() => left.resolve());
    for (const socket of this.webSockets.clients)
      socket.close(Resources.closeGoingAway, Resources.shuttingDown);
    const timer = setTimeout(() => this.terminate(), Resources.closingTime);
    await Promise.all([stopped.promise, left.promise]);
    clearTimeout(timer);
  }

  private static pathOf(request: IncomingMessage): string {
    return String(request.url).replace(/\?.*$/su, "");
  }

  private static header(request: IncomingMessage, name: string): string | undefined {
    const value = request.headers[name];
    return Object.isString(value) ? value : undefined;
  }

  private static answer(response: ServerResponse, status: number, body: string): void {
    response.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
    response.end(body);
  }

  private static turnAway(response: ServerResponse, status: number): void {
    response.writeHead(status, { "content-type": "application/json", "cache-control": "no-store", connection: "close" });
    response.end();
  }

  private static refuse(socket: Duplex, status: string): void {
    finished(socket, { readable: false }, () => socket.destroy());
    socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
  }

  private terminate(): void {
    for (const socket of this.webSockets.clients)
      socket.terminate();
  }

  private request(request: IncomingMessage, response: ServerResponse): void {
    const route = RelayServer.pathOf(request);
    if (request.method === "GET" && route === Resources.healthPath)
      RelayServer.answer(response, 200, JSON.stringify({ version: this.version, protocols: Resources.protocolVersions }));
    else if (request.method === "POST" && route === this.hookPath)
      this.hook(request, response);
    else
      RelayServer.answer(response, 404, "");
  }

  private hook(request: IncomingMessage, response: ServerResponse): void {
    response.on("finish", () => this.tally.count(Resources.deliveryCount, response.statusCode));
    const signature = RelayServer.header(request, Resources.signatureHeader);
    if (!GitHubDeliveries.isSignature(signature)) {
      RelayServer.answer(response, 401, "");
      return;
    }
    if (Number(RelayServer.header(request, Resources.lengthHeader)) > Resources.maximumBody) {
      RelayServer.turnAway(response, 413);
      return;
    }
    const address = ClientAddress.of(request, this.addressHeader);
    if (Object.isNull(address)) {
      RelayServer.turnAway(response, 403);
      return;
    }
    const body = new DeliveryBody(this.room, address, Resources.maximumBody);
    const timer = setTimeout(() => {
      body.expire();
      RelayServer.turnAway(response, 408);
    }, this.limits.bodyTime);
    request.on("data", (t: Buffer) => {
      body.add(t);
      if (Object.isNull(body.refusal) || response.headersSent)
        return;
      clearTimeout(timer);
      RelayServer.turnAway(response, body.refusal);
    });
    request.on("end", () => {
      clearTimeout(timer);
      if (!response.headersSent)
        RelayServer.answer(response, this.handler.handle(signature, RelayServer.header(request, Resources.eventHeader), body.read()), "");
    });
    request.on("close", () => {
      clearTimeout(timer);
      body.release();
    });
  }

  private upgrade(request: IncomingMessage, socket: Duplex, head: Buffer): void {
    const address = ClientAddress.of(request, this.addressHeader);
    if (RelayServer.pathOf(request) !== Resources.livePath)
      RelayServer.refuse(socket, "404 Not Found");
    else if (Object.isNull(address) || !Object.isUndefined(RelayServer.header(request, Resources.originHeader)))
      this.refuseLive(socket, 403, "Forbidden");
    else if (!this.admission.enter(address))
      this.refuseLive(socket, 503, "Service Unavailable");
    else
      this.accept(request, socket, head, address);
  }

  private refuseLive(socket: Duplex, status: number, text: string): void {
    this.tally.count(Resources.upgradeCount, status);
    RelayServer.refuse(socket, `${status} ${text}`);
  }

  private accept(request: IncomingMessage, socket: Duplex, head: Buffer, address: string): void {
    let isOpen = false;
    socket.once("close", () => {
      if (isOpen)
        return;
      this.admission.settle(address);
      this.admission.leave(address);
    });
    this.webSockets.handleUpgrade(request, socket, head, t => {
      isOpen = true;
      const live = new LiveSocket(t, this.tally);
      const session = new LiveSession(live, this.bus, this.accesses, this.limits, this.admission, address);
      live.start(session);
      session.start();
    });
  }
}
