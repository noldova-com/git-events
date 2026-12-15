/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import assert from "node:assert/strict";

import { afterEach, beforeEach, describe, it } from "vitest";

import { CheckStage } from "../fixtures/check-stage.ts";
import { FakeAnswer } from "../fixtures/fake-answer.ts";
import type { LiveApp } from "../fixtures/live-app.ts";

class CheckEnd {
  public readonly name: string;
  public readonly run: (stage: CheckStage) => Promise<LiveApp>;
  public readonly own: string;
  public readonly older: string;

  public constructor(name: string, own: string, older: string, run: (stage: CheckStage) => Promise<LiveApp>) {
    this.name = name;
    this.own = own;
    this.older = older;
    this.run = run;
  }

  public static answered(name: string, own: string, older: string, path: string, answer: FakeAnswer): CheckEnd {
    return new CheckEnd(name, own, older, t => {
      t.github.answers.set(path, answer);
      return t.checkAsync();
    });
  }
}

describe("LiveGrants", () => {
  const all = "11,12,21 open";
  const closed = " 4003";
  const [list, page] = ["/user/installations", "/user/installations/2/repositories"];
  const less = new Map<string, readonly number[]>([["1", [11]], ["2", [21]]]);
  let stage: CheckStage;

  beforeEach(async () => {
    stage = new CheckStage();
    await stage.github.startAsync();
  });
  afterEach(async () => {
    stage.leave();
    await stage.github.stopAsync();
  });

  const ends = [
    new CheckEnd("complete, the same as before", all, all, t => t.checkAsync()),
    new CheckEnd("complete, with less", "11,21 open", closed, t => {
      t.github.repositories = less;
      return t.checkAsync();
    }),
    new CheckEnd("complete, with more", "11,12,21,22 open", closed, t => {
      t.github.repositories = new Map<string, readonly number[]>([["1", [11, 12]], ["2", [21, 22]]]);
      return t.checkAsync();
    }),
    new CheckEnd("complete, with one installation suspended", "21 open", closed, t => {
      t.github.installations = [{ id: 1, app_id: 42, suspended_at: "2026-12-01T00:00:00Z" }, { id: 2, app_id: 42 }];
      return t.checkAsync();
    }),
    new CheckEnd("empty, with no repository", " open", closed, t => {
      t.github.repositories = new Map<string, readonly number[]>([["1", []], ["2", []]]);
      return t.checkAsync();
    }),
    new CheckEnd("empty, with no installation", " 4004", closed, t => {
      t.github.installations = [];
      return t.checkAsync();
    }),
    ...[403, 404].flatMap(t => [
      CheckEnd.answered(`${t} for the person`, " 1013", closed, "/user", new FakeAnswer(t)),
      CheckEnd.answered(`${t} for the list of installations`, " 1013", closed, list, new FakeAnswer(t)),
      CheckEnd.answered(`${t} for one installation on its first page`, "11,12 open", closed, page, new FakeAnswer(t)),
      new CheckEnd(`${t} for one installation on a later page`, "11,12 open", closed, stage => {
        stage.github.repositories = new Map<string, readonly number[]>([["1", [11, 12]], ["2", Array.from({ length: 101 }, (_, i) => 1000 + i)]]);
        stage.github.answers.set(`${page}?per_page=100&page=2`, new FakeAnswer(t));
        return stage.checkAsync();
      }),
      new CheckEnd(`${t} for every installation`, " open", closed, stage => {
        stage.github.answers.set("/user/installations/1/repositories", new FakeAnswer(t));
        stage.github.answers.set(page, new FakeAnswer(t));
        return stage.checkAsync();
      })]),
    ...["/user", list, "/user/installations/1/repositories", page].flatMap(t => [
      CheckEnd.answered(`401 at ${t}`, " 4001", closed, t, new FakeAnswer(401)),
      CheckEnd.answered(`rate limit at ${t}`, " 1013", closed, t, new FakeAnswer(403, { "retry-after": "60" })),
      CheckEnd.answered(`429 at ${t}`, " 1013", closed, t, new FakeAnswer(429)),
      CheckEnd.answered(`502 at ${t}`, " 1013", closed, t, new FakeAnswer(502)),
      CheckEnd.answered(`no JSON at ${t}`, " 1013", closed, t, new FakeAnswer(200, {}, "<html>"))]),
    new CheckEnd("502 on a later page", " 1013", closed, t => {
      t.github.repositories = new Map<string, readonly number[]>([["1", [11, 12]], ["2", Array.from({ length: 101 }, (_, i) => 1000 + i)]]);
      t.github.answers.set(`${page}?per_page=100&page=2`, new FakeAnswer(502));
      return t.checkAsync();
    }),
    new CheckEnd("with more repositories than the limit", " 4005", closed, t => {
      t.github.repositories = new Map<string, readonly number[]>([["1", Array.from({ length: 5001 }, (_, i) => 1000 + i)]]);
      t.github.installations = [{ id: 1, app_id: 42 }];
      return t.checkAsync();
    }),
    new CheckEnd("broken off", " 1013", closed, t => {
      t.github.answers.set(page, new FakeAnswer(200, { "content-length": "100" }, "{"));
      t.github.cutsOff = true;
      return t.checkAsync();
    }),
    new CheckEnd("out of time", " 1013", closed, t => {
      t.github.gate = new Promise<void>(() => undefined);
      return t.connect("t", 50).checkedAsync();
    }),
    new CheckEnd("overtaken by one that found the same", closed, all, async t =>
      (await t.duringCheckAsync(() => t.checkAsync())).checkedAsync()),
    new CheckEnd("overtaken by one that found less", closed, closed, async t =>
      (await t.duringCheckAsync(() => {
        t.github.repositories = less;
        return t.checkAsync();
      })).checkedAsync()),
    new CheckEnd("overtaken by an empty one", closed, closed, async t =>
      (await t.duringCheckAsync(async () => {
        const installations = t.github.installations;
        t.github.installations = [];
        await t.checkAsync();
        t.github.installations = installations;
      })).checkedAsync()),
    new CheckEnd("overtaken by a refused one", closed, closed, async t =>
      (await t.duringCheckAsync(async () => {
        t.github.answers.set("/user", new FakeAnswer(401));
        await t.checkAsync();
        t.github.answers.clear();
      })).checkedAsync()),
    new CheckEnd("overtaken, and finds less itself", closed, closed, async t =>
      (await t.duringCheckAsync(async () => {
        await t.checkAsync();
        t.github.repositories = less;
      })).checkedAsync()),
    new CheckEnd("overtaken by a failed one", closed, closed, async t =>
      (await t.duringCheckAsync(async () => {
        t.github.answers.set("/user", new FakeAnswer(502));
        await t.checkAsync();
        t.github.answers.clear();
      })).checkedAsync()),
    new CheckEnd("overtaken by one whose app left", closed, closed, async t =>
      (await t.duringCheckAsync(() => t.leaveDuringCheckAsync())).checkedAsync()),
    new CheckEnd("left by its app", " 1013", closed, t => t.leaveDuringCheckAsync()),
    ...[403, 404].map(t => new CheckEnd(`${t} for one installation, and then a failure at another`, " 1013", closed, stage => {
      stage.github.answers.set("/user/installations/1/repositories", new FakeAnswer(t));
      stage.github.answers.set(page, new FakeAnswer(502));
      return stage.checkAsync();
    })),
    new CheckEnd("one installation suspended, and then a failure at another", " 1013", closed, t => {
      t.github.installations = [{ id: 1, app_id: 42, suspended_at: "2026-12-01T00:00:00Z" }, { id: 2, app_id: 42 }];
      t.github.answers.set(page, new FakeAnswer(502));
      return t.checkAsync();
    }),
    new CheckEnd("less in one installation, and then a failure at another", " 1013", closed, t => {
      t.github.repositories = less;
      t.github.answers.set(page, new FakeAnswer(502));
      return t.checkAsync();
    })
  ];

  it.each(ends)("gives only what one complete check found, and closes the token's older connection unless it found the same: $name", async end => {
    const older = await stage.checkAsync();
    const other = await stage.checkAsync("u");

    const own = await end.run(stage);

    const [ownState, olderState, otherState] = [own, older, other]
      .map(t => `${t.grants("github.com", ["11", "12", "21", "22", "1000"])} ${t.closing === "" ? "open" : t.closing}`);
    assert.deepEqual([ownState, olderState, otherState], [end.own, end.older, all]);
    stage.leave();
    assert.equal(stage.admission.heldIds, 0);
  });

  it.each(ends)("gives the same when no older connection is open: $name", async end => {
    const own = await end.run(stage);

    assert.equal(`${own.grants("github.com", ["11", "12", "21", "22", "1000"])} ${own.closing === "" ? "open" : own.closing}`, end.own);
    stage.leave();
    assert.equal(stage.admission.heldIds, 0);
  });
});
