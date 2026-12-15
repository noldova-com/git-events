/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import assert from "node:assert/strict";

import { afterEach, beforeEach, describe, it, vi } from "vitest";

import { AccessFailedException } from "../../src/exceptions/access-failed.exception.ts";
import { AccessRefusedException } from "../../src/exceptions/access-refused.exception.ts";
import type { IRepositoryAccess } from "../../src/interfaces/i-repository-access.ts";
import { LiveAdmission } from "../../src/live/live-admission.ts";
import { RelayLimits } from "../../src/settings/relay-limits.ts";
import { LiveSession } from "../../src/live/live-session.ts";
import { AccessChange } from "../../src/notices/access-change.ts";
import { HostNotice } from "../../src/notices/host-notice.ts";
import { NoticeBus } from "../../src/notices/notice-bus.ts";
import { NoticeKind } from "../../src/notices/notice-kind.ts";
import { FixedAccess } from "../fixtures/fixed-access.ts";
import { ManualClock } from "../fixtures/manual-clock.ts";
import { RecordingLog } from "../fixtures/recording-log.ts";
import { RecordingSocket } from "../fixtures/recording-socket.ts";

class Rig {
  public static readonly LIMITS: RelayLimits = new RelayLimits({ authenticationTimeout: 200, pingInterval: 50, accessTimeout: 1000, connectionTime: 3000,
    maximumSubscriptions: 2, maximumMessages: 10, maximumConnections: 10 });

  public readonly socket: RecordingSocket = new RecordingSocket();
  public readonly bus: NoticeBus = new NoticeBus(new RecordingLog());
  public readonly access: FixedAccess;
  public readonly session: LiveSession;

  public constructor(answer: ReadonlySet<string> | Promise<ReadonlySet<string>> | Error = new Set(["1", "2", "3"]), limits: RelayLimits = Rig.LIMITS,
    admission: LiveAdmission = new LiveAdmission(limits, new ManualClock()), user: string = "7") {
    this.access = new FixedAccess("github.com", answer, user);
    this.session = new LiveSession(this.socket, this.bus, new Map<string, IRepositoryAccess>([["github.com", this.access]]), limits, admission, "192.0.2.1");
    assert.equal(admission.enter("192.0.2.1"), true);
    this.session.start();
  }

  public async sendAsync(message: object): Promise<void> {
    this.session.message(JSON.stringify(message));
    await new Promise(t => setImmediate(t));
  }

  public authenticateAsync(): Promise<void> {
    return this.sendAsync({ authenticate: { v: 1, server: "github.com", token: "ghu_made_up" } });
  }
}

describe("LiveSession", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("checks the token once, subscribes only repositories the user can read up to its limit, and passes only their notices", async () => {
    const rig = new Rig();

    await rig.authenticateAsync();
    await rig.sendAsync({ subscribe: { server: "github.com", repositories: ["1", "9"] } });
    await rig.sendAsync({ subscribe: { server: "github.com", repositories: ["1", "2", "3"] } });
    rig.bus.publish(new HostNotice("github.com", "2", NoticeKind.Checks, 4, "abc"));
    rig.bus.publish(new HostNotice("github.com", "3", NoticeKind.Checks, null, "def"));
    rig.bus.publish(new HostNotice("gitlab.com", "2", NoticeKind.Run, null, "ghi", "5"));
    await rig.sendAsync({ unsubscribe: { server: "github.com", repositories: ["2", "9"] } });
    rig.bus.publish(new HostNotice("github.com", "2", NoticeKind.Checks, 4, "abc"));
    await rig.sendAsync({ subscribe: { server: "github.com", repositories: ["3"] } });

    assert.deepEqual(rig.access.tokens, ["ghu_made_up"]);
    assert.deepEqual(rig.socket.sent, [
      '{"authenticated":{"server":"github.com"}}',
      '{"subscribed":{"server":"github.com","repositories":["1"],"refused":["9"]}}',
      '{"subscribed":{"server":"github.com","repositories":["1","2"],"refused":["3"]}}',
      '{"v":1,"server":"github.com","repository":"2","kind":"checks","pullRequest":4,"commit":"abc","run":null,"issue":null}',
      '{"unsubscribed":{"server":"github.com","repositories":["2"]}}',
      '{"subscribed":{"server":"github.com","repositories":["3"],"refused":[]}}']);
    assert.deepEqual(rig.socket.closes, []);
    rig.session.closed();
    assert.equal(rig.bus.size, 0);
  });

  it("closes a connection that doesn't authenticate in time, and pings while it is open", () => {
    const rig = new Rig();

    vi.advanceTimersByTime(199);
    assert.deepEqual(rig.socket.closes, []);
    vi.advanceTimersByTime(1);

    assert.deepEqual(rig.socket.closes, ["4001 The connection didn't authenticate in time."]);
    assert.equal(rig.socket.pings, 4);
    rig.session.closed();
    vi.advanceTimersByTime(10_000);
    assert.equal(rig.socket.pings, 4);
    assert.equal(rig.socket.closes.length, 1);
  });

  it("gives a slow check the time it needs, past the time to authenticate", () => {
    const rig = new Rig(new Promise<ReadonlySet<string>>(() => undefined));

    rig.session.message(JSON.stringify({ authenticate: { v: 1, server: "github.com", token: "t" } }));
    vi.advanceTimersByTime(1000);

    assert.deepEqual(rig.socket.closes, []);
    rig.session.closed();
  });

  it("closes a working connection once its time is up, so the next one checks again what the person can read", async () => {
    const rig = new Rig();
    await rig.authenticateAsync();
    await rig.sendAsync({ subscribe: { server: "github.com", repositories: ["1"] } });

    vi.advanceTimersByTime(2999);
    assert.deepEqual(rig.socket.closes, []);
    vi.advanceTimersByTime(1);
    assert.deepEqual(rig.socket.closes, ["4003 Connect again, so the relay checks what you can read."]);
    rig.session.closed();

    const later = new Rig(new Set(["2"]));
    await later.authenticateAsync();
    await later.sendAsync({ subscribe: { server: "github.com", repositories: ["1", "2"] } });
    later.bus.publish(new HostNotice("github.com", "1", NoticeKind.Issue, null, null, null, 9));
    assert.deepEqual(later.socket.sent.slice(1), ['{"subscribed":{"server":"github.com","repositories":["2"],"refused":["1"]}}']);
    later.session.closed();
  });

  it("answers the same for a private repository the person can't read as for one that doesn't exist, and passes none of its notices", async () => {
    const rig = new Rig(new Set(["1"]));
    await rig.authenticateAsync();

    await rig.sendAsync({ subscribe: { server: "github.com", repositories: ["777"] } });
    await rig.sendAsync({ subscribe: { server: "github.com", repositories: ["999999999"] } });
    rig.bus.publish(new HostNotice("github.com", "777", NoticeKind.PullRequest, 1, "abc"));

    assert.deepEqual(rig.socket.sent.slice(1), ['{"subscribed":{"server":"github.com","repositories":[],"refused":["777"]}}',
      '{"subscribed":{"server":"github.com","repositories":[],"refused":["999999999"]}}']);
    rig.session.closed();
  });

  it("closes on a version, server or message it doesn't know, on a second authentication, and on subscribing before authenticating", async () => {
    const cases: readonly SessionCase[] = [
      new SessionCase("version", [{ authenticate: { v: 2, server: "github.com", token: "t" } }], "4002 The relay doesn't speak that protocol version."),
      new SessionCase("server", [{ authenticate: { v: 1, server: "gitlab.com", token: "t" } }], "1008 This relay doesn't serve that server."),
      new SessionCase("message", [{ hello: {} }], "1008 The relay doesn't understand that message."),
      new SessionCase("field", [{ authenticate: { v: 1, server: "github.com" } }], "1008 The relay doesn't understand that message."),
      new SessionCase("again", [{ authenticate: { v: 1, server: "github.com", token: "t" } }, { authenticate: { v: 1, server: "github.com", token: "t" } }],
        "1008 This connection is already authenticated for that server."),
      new SessionCase("early", [{ subscribe: { server: "github.com", repositories: ["1"] } }], "1008 Authenticate before subscribing."),
      new SessionCase("early end", [{ unsubscribe: { server: "github.com", repositories: ["1"] } }], "1008 Authenticate before subscribing.")];

    for (const item of cases) {
      const rig = new Rig();
      for (const message of item.messages)
        await rig.sendAsync(message);
      assert.deepEqual(rig.socket.closes, [item.closing], item.name);
      rig.session.closed();
    }
    const rig = new Rig();
    rig.session.message("not json");
    assert.deepEqual(rig.socket.closes, ["1008 The relay doesn't understand that message."]);
    rig.session.closed();
  });

  it("closes as unauthenticated when the server refuses the token, and asks to try again when the check fails", async () => {
    const refused = new Rig(new AccessRefusedException("refused"));
    const failed = new Rig(new AccessFailedException("failed"));

    await refused.authenticateAsync();
    await failed.authenticateAsync();

    assert.deepEqual(refused.socket.closes, ["4001 The server refused the token."]);
    assert.deepEqual(failed.socket.closes, ["1013 The relay couldn't check the token with the server."]);
    refused.session.closed();
    failed.session.closed();
  });

  it("closes a connection that sends too many messages between two pings", async () => {
    const rig = new Rig();
    await rig.authenticateAsync();
    for (let index = 0; index < 9; index++)
      await rig.sendAsync({ subscribe: { server: "github.com", repositories: ["1"] } });
    vi.advanceTimersByTime(50);
    for (let index = 0; index < 10; index++)
      await rig.sendAsync({ subscribe: { server: "github.com", repositories: ["1"] } });
    assert.deepEqual(rig.socket.closes, []);

    await rig.sendAsync({ subscribe: { server: "github.com", repositories: ["1"] } });

    assert.deepEqual(rig.socket.closes, ["1008 The connection sent too many messages."]);
    assert.equal(rig.socket.sent.length, 20);
    rig.session.closed();
  });

  it("closes as failed when passing it a notice broke", () => {
    const rig = new Rig();
    rig.session.fail();
    assert.deepEqual(rig.socket.closes, ["1011 A connection failed and was closed."]);
    rig.session.closed();
  });

  it("asks an app to try again while its number of checks is running, and checks again once one ends", async () => {
    const admission = new LiveAdmission(new RelayLimits({ maximumChecks: 1 }), new ManualClock());
    const waiting = Promise.withResolvers<ReadonlySet<string>>();
    const slow = new Rig(waiting.promise, Rig.LIMITS, admission);
    const refused = new Rig(new Set(["1"]), Rig.LIMITS, admission);
    const later = new Rig(new Set(["1"]), Rig.LIMITS, admission);

    await slow.authenticateAsync();
    await refused.authenticateAsync();
    assert.deepEqual(refused.socket.closes, ["1013 The relay is checking too many tokens."]);
    assert.deepEqual(refused.access.tokens, []);
    waiting.resolve(new Set(["1"]));
    await waiting.promise;
    await new Promise(t => setImmediate(t));
    await later.authenticateAsync();

    assert.deepEqual(later.socket.sent, ['{"authenticated":{"server":"github.com"}}']);
    for (const rig of [slow, refused, later])
      rig.session.closed();
  });

  it("asks an app to try again past its user's number of connections, whatever their tokens, and takes one again once another closes", async () => {
    const admission = new LiveAdmission(new RelayLimits({ maximumPerUser: 1 }), new ManualClock());
    const first = new Rig(new Set(["1"]), Rig.LIMITS, admission);
    const second = new Rig(new Set(["1"]), Rig.LIMITS, admission);
    const other = new Rig(new Set(["1"]), Rig.LIMITS, admission, "8");
    const third = new Rig(new Set(["1"]), Rig.LIMITS, admission);

    await first.authenticateAsync();
    await second.sendAsync({ authenticate: { v: 1, server: "github.com", token: "another_token" } });
    await other.authenticateAsync();
    assert.deepEqual(second.socket.closes, ["1013 The relay has no room for another connection of yours."]);
    assert.deepEqual(other.socket.closes, []);
    first.session.closed();
    await third.authenticateAsync();

    assert.deepEqual(third.socket.closes, []);
    for (const rig of [second, other, third])
      rig.session.closed();
    assert.equal(admission.heldIds, 0);
  });

  it("closes a token's older connection when a newer check of it finds something else, and passes it no notice meanwhile", async () => {
    const admission = new LiveAdmission(Rig.LIMITS, new ManualClock());
    const older = new Rig(new Set(["1", "2"]), Rig.LIMITS, admission);
    const newer = new Rig(new Set(["2"]), Rig.LIMITS, admission);
    await older.authenticateAsync();
    await older.sendAsync({ subscribe: { server: "github.com", repositories: ["1", "2"] } });

    await newer.authenticateAsync();
    older.bus.publish(new HostNotice("github.com", "2", NoticeKind.Issue, null, null, null, 9));
    await newer.sendAsync({ subscribe: { server: "github.com", repositories: ["1", "2"] } });

    assert.deepEqual([older.socket.sent.length, older.socket.closes], [2, ["4003 Connect again, because another check of this token ended."]]);
    assert.deepEqual([newer.socket.sent.at(-1), newer.socket.closes], ['{"subscribed":{"server":"github.com","repositories":["2"],"refused":["1"]}}', []]);
    older.session.closed();
    newer.session.closed();
    assert.equal(admission.heldIds, 0);
  });

  it("closes the open connection and the running check of a token the server refuses, and leaves another token's alone", async () => {
    const admission = new LiveAdmission(Rig.LIMITS, new ManualClock());
    const waiting = Promise.withResolvers<ReadonlySet<string>>();
    const open = new Rig(new Set(["1"]), Rig.LIMITS, admission);
    const slow = new Rig(waiting.promise, Rig.LIMITS, admission);
    const refused = new Rig(new AccessRefusedException("refused"), Rig.LIMITS, admission);
    const other = new Rig(new Set(["1"]), Rig.LIMITS, admission);
    await other.sendAsync({ authenticate: { v: 1, server: "github.com", token: "another_token" } });
    for (const rig of [open, slow, refused])
      await rig.authenticateAsync();

    waiting.resolve(new Set(["1"]));
    await new Promise(t => setImmediate(t));

    assert.deepEqual(refused.socket.closes, ["4001 The server refused the token."]);
    for (const rig of [open, slow])
      assert.deepEqual(rig.socket.closes, ["4003 Connect again, because another check of this token ended."]);
    assert.deepEqual([slow.socket.sent, other.socket.closes], [[], []]);
    for (const rig of [open, slow, refused, other])
      rig.session.closed();
    assert.equal(admission.heldIds, 0);
  });

  it("never gives a person's narrow token what the wide one reads, nor takes it from the wide one, whichever connects last", async () => {
    for (const isNarrowFirst of [true, false]) {
      const admission = new LiveAdmission(Rig.LIMITS, new ManualClock());
      const narrow = new Rig(new Set(["1"]), Rig.LIMITS, admission);
      const wide = new Rig(new Set(["1", "2"]), Rig.LIMITS, admission);
      for (const rig of isNarrowFirst ? [narrow, wide] : [wide, narrow])
        await rig.sendAsync({ authenticate: { v: 1, server: "github.com", token: rig === narrow ? "narrow" : "wide" } });

      for (const rig of [narrow, wide]) {
        await rig.sendAsync({ subscribe: { server: "github.com", repositories: ["1", "2"] } });
        rig.bus.publish(new HostNotice("github.com", "2", NoticeKind.Issue, null, null, null, 9));
      }

      assert.deepEqual(narrow.socket.sent.slice(1), ['{"subscribed":{"server":"github.com","repositories":["1"],"refused":["2"]}}']);
      assert.deepEqual(wide.socket.sent.slice(1), ['{"subscribed":{"server":"github.com","repositories":["1","2"],"refused":[]}}',
        '{"v":1,"server":"github.com","repository":"2","kind":"issue","pullRequest":null,"commit":null,"run":null,"issue":9}']);
      narrow.session.closed();
      wide.session.closed();
    }
  });

  it("closes a token that sees no installation of the App, and takes none of its person's places for it", async () => {
    const limits = new RelayLimits({ maximumPerUser: 1 });
    const admission = new LiveAdmission(limits, new ManualClock());
    const [socket, bus] = [new RecordingSocket(), new NoticeBus(new RecordingLog())];
    const foreign = new LiveSession(socket, bus, new Map<string, IRepositoryAccess>([["github.com", new FixedAccess("github.com", new Set(), "7", new Set())]]),
      limits, admission, "192.0.2.1");
    assert.equal(admission.enter("192.0.2.1"), true);
    foreign.start();
    foreign.message(JSON.stringify({ authenticate: { v: 1, server: "github.com", token: "foreign" } }));
    await new Promise(t => setImmediate(t));
    const own = new Rig(new Set(["1"]), limits, admission);
    await own.authenticateAsync();
    own.session.message(JSON.stringify({ subscribe: { server: "github.com", repositories: ["1"] } }));

    assert.deepEqual(socket.closes, ["4004 The token sees no installation of the relay's GitHub App."]);
    assert.deepEqual(own.socket.closes, []);
    foreign.closed();
    own.session.closed();
    assert.equal(admission.heldIds, 0);
  });

  it("closes a connection at once when access changes for its repository, its installation or its person, and leaves others alone", async () => {
    const changes = [AccessChange.ofRepository("github.com", "1"), AccessChange.ofInstallation("github.com", "50"), AccessChange.ofUser("github.com", "7")];
    const others = [AccessChange.ofRepository("github.com", "9"), AccessChange.ofInstallation("github.com", "51"), AccessChange.ofUser("github.com", "8"),
      AccessChange.ofUser("ghe.example.com", "7")];

    for (const change of changes) {
      const rig = new Rig(new Set(["1"]));
      await rig.authenticateAsync();
      for (const other of others)
        rig.bus.announce(other);
      assert.deepEqual(rig.socket.closes, []);
      rig.bus.announce(change);
      assert.deepEqual(rig.socket.closes, ["4003 Connect again, because GitHub says that access changed."]);
      rig.session.closed();
    }
  });

  it("closes a connection whose check was running when access changed, as the check may have read it before", async () => {
    for (const isAffected of [true, false]) {
      const waiting = Promise.withResolvers<ReadonlySet<string>>();
      const rig = new Rig(waiting.promise);
      await rig.authenticateAsync();

      rig.bus.announce(AccessChange.ofRepository("github.com", isAffected ? "1" : "9"));
      waiting.resolve(new Set(["1"]));
      await new Promise(t => setImmediate(t));

      assert.deepEqual([rig.socket.sent.length, rig.socket.closes], isAffected ? [0, ["4003 Connect again, because GitHub says that access changed."]] : [1, []]);
      rig.session.closed();
    }
  });

  it("remembers a change of access until every running check has ended", async () => {
    const [first, second] = [Promise.withResolvers<ReadonlySet<string>>(), Promise.withResolvers<ReadonlySet<string>>()];
    const socket = new RecordingSocket();
    const bus = new NoticeBus(new RecordingLog());
    const accesses = new Map<string, IRepositoryAccess>([["github.com", new FixedAccess("github.com", first.promise)],
      ["ghe.example.com", new FixedAccess("ghe.example.com", second.promise)]]);
    const admission = new LiveAdmission(Rig.LIMITS, new ManualClock());
    assert.equal(admission.enter("192.0.2.1"), true);
    const session = new LiveSession(socket, bus, accesses, Rig.LIMITS, admission, "192.0.2.1");
    session.start();
    for (const server of accesses.keys())
      session.message(JSON.stringify({ authenticate: { v: 1, server, token: "t" } }));

    bus.announce(AccessChange.ofRepository("ghe.example.com", "2"));
    first.resolve(new Set(["1"]));
    await new Promise(t => setImmediate(t));
    assert.deepEqual(socket.closes, []);
    second.resolve(new Set(["2"]));
    await new Promise(t => setImmediate(t));

    assert.deepEqual([socket.sent.length, socket.closes], [1, ["4003 Connect again, because GitHub says that access changed."]]);
    session.closed();
  });

  it("doesn't ask the server again about a token it refused, or about one no server gives out", async () => {
    const admission = new LiveAdmission(Rig.LIMITS, new ManualClock());
    const first = new Rig(new AccessRefusedException("refused"), Rig.LIMITS, admission);
    const again = new Rig(new Set(["1"]), Rig.LIMITS, admission);
    const broken = new Rig(new Set(["1"]), Rig.LIMITS, admission);

    await first.authenticateAsync();
    await again.authenticateAsync();
    await broken.sendAsync({ authenticate: { v: 1, server: "github.com", token: "a\nb" } });

    assert.deepEqual([again.access.tokens, broken.access.tokens], [[], []]);
    for (const rig of [first, again, broken]) {
      assert.deepEqual(rig.socket.closes, ["4001 The server refused the token."]);
      rig.session.closed();
    }
  });

  it("gives back every place when a connection closes during its check, and counts one connection to two servers once", async () => {
    const admission = new LiveAdmission(new RelayLimits({ maximumConnections: 1, maximumChecks: 1 }), new ManualClock());
    const waiting = Promise.withResolvers<ReadonlySet<string>>();
    const gone = new Rig(waiting.promise, Rig.LIMITS, admission);
    await gone.authenticateAsync();
    assert.equal(admission.enter("192.0.2.2"), false);
    gone.session.closed();
    waiting.resolve(new Set(["1"]));
    await new Promise(t => setImmediate(t));
    assert.deepEqual([gone.socket.sent, gone.socket.closes, admission.heldIds], [[], [], 0]);

    const socket = new RecordingSocket();
    const accesses = new Map<string, IRepositoryAccess>([["github.com", new FixedAccess("github.com", new Set(["1"]))],
      ["ghe.example.com", new FixedAccess("ghe.example.com", new Set(["2"]))]]);
    const session = new LiveSession(socket, new NoticeBus(new RecordingLog()), accesses, Rig.LIMITS, admission, "192.0.2.1");
    assert.equal(admission.enter("192.0.2.1"), true);
    session.start();
    for (const server of ["github.com", "ghe.example.com"]) {
      session.message(JSON.stringify({ authenticate: { v: 1, server, token: "t" } }));
      await new Promise(t => setImmediate(t));
    }
    assert.deepEqual([socket.closes, socket.sent.length, admission.heldIds], [[], 2, 4]);
    session.closed();
    assert.deepEqual([admission.heldIds, admission.enter("192.0.2.1")], [0, true]);
  });

  it("doesn't hide an error that isn't the message's fault", async () => {
    const rig = new Rig();
    await rig.authenticateAsync();
    rig.socket.failure = new Error("broken");

    assert.throws(() => rig.session.message(JSON.stringify({ unsubscribe: { server: "github.com", repositories: [] } })), { message: "broken" });
    rig.session.closed();
  });
});

class SessionCase {
  public readonly name: string;
  public readonly messages: readonly object[];
  public readonly closing: string;

  public constructor(name: string, messages: readonly object[], closing: string) {
    this.name = name;
    this.messages = messages;
    this.closing = closing;
  }
}
