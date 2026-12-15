/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import assert from "node:assert/strict";

import "@noldova/context.core";
import { JsonException } from "@noldova/context.json";
import { afterEach, beforeEach, describe, it } from "vitest";

import { GitHubAccess } from "../../src/access/github-access.ts";
import { AccessFailedException } from "../../src/exceptions/access-failed.exception.ts";
import { AccessForbiddenException } from "../../src/exceptions/access-forbidden.exception.ts";
import { AccessRefusedException } from "../../src/exceptions/access-refused.exception.ts";
import { TooManyRepositoriesException } from "../../src/exceptions/too-many-repositories.exception.ts";
import { FakeAnswer } from "../fixtures/fake-answer.ts";
import { FakeGitHub } from "../fixtures/fake-github.ts";

describe("GitHubAccess", () => {
  let github: FakeGitHub;
  let access: GitHubAccess;

  beforeEach(async () => {
    github = new FakeGitHub();
    await github.startAsync();
    access = new GitHubAccess(FakeGitHub.APP_ID, "github.com", github.address);
  });
  afterEach(() => github.stopAsync());

  it("lists the repositories of the app's own installations that the token's user can see, page by page", async () => {
    github.installations = [{ id: 1, app_id: 42 }, { id: 2, app_id: 42 }, { id: 3, app_id: 43 }];
    github.repositories = new Map<string, readonly number[]>([["1", Array.from({ length: 101 }, (_, t) => 1000 + t)], ["2", [21]], ["3", [31]]]);

    const readable = await access.readableAsync("ghu_made_up", AbortSignal.timeout(5000));

    assert.equal(access.server, "github.com");
    assert.equal(readable.ids.size, 102);
    assert.equal(readable.ids.has("1100") && readable.ids.has("21"), true);
    assert.equal(readable.ids.has("31"), false);
    assert.equal(readable.user, "7");
    assert.deepEqual([...readable.installations], ["1", "2"]);
    assert.deepEqual(github.requests, ["Bearer ghu_made_up /user",
      "Bearer ghu_made_up /user/installations?per_page=100&page=1",
      "Bearer ghu_made_up /user/installations/1/repositories?per_page=100&page=1", "Bearer ghu_made_up /user/installations/1/repositories?per_page=100&page=2",
      "Bearer ghu_made_up /user/installations/2/repositories?per_page=100&page=1"]);
  });

  it("fails for more repositories than its number, so no list is cut off and one person can't fill the memory", async () => {
    for (const [maximum, requests] of [[3, 4], [2, 4], [1, 3]] as const) {
      github.requests.length = 0;
      const limited = new GitHubAccess(FakeGitHub.APP_ID, "github.com", github.address, maximum);

      if (maximum === 3)
        assert.deepEqual([...(await limited.readableAsync("t", AbortSignal.timeout(5000))).ids], ["11", "12", "21"]);
      else
        await assert.rejects(limited.readableAsync("t", AbortSignal.timeout(5000)), TooManyRepositoriesException);
      assert.equal(github.requests.length, requests);
    }
  });

  it("takes 5,000 repositories of one installation, and fails for a list that goes on past its number of pages", async () => {
    const large = new GitHubAccess(FakeGitHub.APP_ID, "github.com", github.address, 10_000);
    github.installations = [{ id: 1, app_id: 42 }];

    github.repositories = new Map<string, readonly number[]>([["1", Array.from({ length: 5000 }, (_, t) => 1000 + t)]]);
    assert.equal((await access.readableAsync("t", AbortSignal.timeout(5000))).ids.size, 5000);
    github.repositories = new Map<string, readonly number[]>([["1", Array.from({ length: 5100 }, (_, t) => 1000 + t)]]);
    await assert.rejects(large.readableAsync("t", AbortSignal.timeout(5000)), TooManyRepositoriesException);
  });

  it("leaves out an installation that GitHub lists as suspended, and doesn't ask for its repositories", async () => {
    github.installations = [{ id: 1, app_id: 42, suspended_at: "2026-12-01T00:00:00Z" }, { id: 2, app_id: 42, suspended_at: null }];

    const readable = await access.readableAsync("t", AbortSignal.timeout(5000));

    assert.deepEqual([[...readable.installations], [...readable.ids]], [["2"], ["21"]]);
    assert.equal(github.requests.some(t => t.includes("/installations/1/")), false);
  });

  it("refuses a token only when the server answers 401, at the first read and at a later one", async () => {
    for (const path of ["/user", "/user/installations", "/user/installations/1/repositories"]) {
      github.answers.clear();
      github.answers.set(path, new FakeAnswer(401));
      await assert.rejects(access.readableAsync("t", AbortSignal.timeout(5000)), AccessRefusedException, path);
    }
  });

  it("fails, and doesn't refuse the token, when the server limits requests, fails, redirects or can't be reached", async () => {
    for (const answer of [new FakeAnswer(429), new FakeAnswer(403, { "retry-after": "60" }), new FakeAnswer(403, { "x-ratelimit-remaining": "0" }),
      new FakeAnswer(403), new FakeAnswer(404), new FakeAnswer(502), new FakeAnswer(302, { location: "/elsewhere" }), new FakeAnswer(200, {}, `{"installations":[],"x":"${"a".repeat(2 * 1024 * 1024)}"}`)]) {
      github.answers.set("/user/installations", answer);
      await assert.rejects(access.readableAsync("t", AbortSignal.timeout(5000)), AccessFailedException, String(answer.status));
    }
    github.answers.clear();
    github.answers.set("/user/installations/1/repositories", new FakeAnswer(403, {}, '{"message":"You have exceeded a secondary rate limit."}'));
    await assert.rejects(access.readableAsync("t", AbortSignal.timeout(5000)), AccessFailedException);
    assert.equal(github.requests.some(t => t.includes("/elsewhere")), false);
    await assert.rejects(new GitHubAccess(FakeGitHub.APP_ID).readableAsync("t", AbortSignal.abort()),
      error => error instanceof AccessFailedException && error.message === "The relay couldn't check the token with the server." && Object.isUndefined(error.cause));
  });

  it("fails without the server's error when an answer breaks off", async () => {
    github.answers.set("/user", new FakeAnswer(200, { "content-length": "100" }, "{"));
    github.cutsOff = true;

    await assert.rejects(access.readableAsync("t", AbortSignal.timeout(5000)),
      error => error instanceof AccessFailedException && error.message === "The relay couldn't check the token with the server." && Object.isUndefined(error.cause));
  });

  it("says that it was denied when GitHub denies the person or the list of installations", async () => {
    for (const path of ["/user", "/user/installations"])
      for (const status of [403, 404]) {
        github.answers.clear();
        github.answers.set(path, new FakeAnswer(status));
        await assert.rejects(access.readableAsync("t", AbortSignal.timeout(5000)), AccessForbiddenException, `${path} ${status}`);
      }
  });

  it("gives nothing of an installation that is denied on any page, and everything of the others", async () => {
    github.repositories = new Map<string, readonly number[]>([["1", Array.from({ length: 150 }, (_, t) => 1000 + t)], ["2", [21]]]);
    for (const page of [1, 2])
      for (const status of [403, 404]) {
        github.answers.clear();
        github.answers.set(`/user/installations/1/repositories?per_page=100&page=${page}`, new FakeAnswer(status));
        const readable = await access.readableAsync("t", AbortSignal.timeout(5000));
        assert.deepEqual([[...readable.ids], [...readable.installations]], [["21"], ["1", "2"]]);
      }
  });

  it("stops reading an answer past its maximum size, and lets go of a refused one, without waiting for their end", async () => {
    for (const [status, expected] of [[200, AccessFailedException], [401, AccessRefusedException]] as const) {
      github.endless = new FakeAnswer(status);
      const signal = AbortSignal.timeout(5000);
      await assert.rejects(access.readableAsync("t", signal), expected);
      await github.endlessEnded;
      assert.equal(signal.aborted, false);
    }
  });

  it("takes an answer without a body for an empty one", async () => {
    github.answers.set("/user", new FakeAnswer(204));

    await assert.rejects(access.readableAsync("t", AbortSignal.timeout(5000)), JsonException);
  });
});
