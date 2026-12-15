/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import assert from "node:assert/strict";

import type { JsonObject } from "@noldova/context.json";
import { describe, it } from "vitest";

import { ReadableRepositories } from "../../src/access/readable-repositories.ts";
import { GitHubDeliveries } from "../../src/hooks/github-deliveries.ts";
import { AccessChange } from "../../src/notices/access-change.ts";
import { HostNotice } from "../../src/notices/host-notice.ts";
import { SignedDelivery } from "../fixtures/signed-delivery.ts";

const deliveries = new GitHubDeliveries([SignedDelivery.SECRET]);

class Reading {
  public static of(event: string, payload: object, from: GitHubDeliveries = deliveries): JsonObject {
    const notice = from.read(event, Buffer.from(JSON.stringify(payload)));
    if (!(notice instanceof HostNotice))
      throw new Error(`No notice for ${event}.`);
    return notice.toJson();
  }

  public static notice(fields: JsonObject): JsonObject {
    return { v: 1, server: "github.com", repository: "123", pullRequest: null, commit: null, run: null, issue: null, ...fields };
  }
}

describe("GitHubDeliveries", () => {
  it("takes a body signed with its secret, gives both spellings of a signature one digest, and refuses a malformed or wrong one", () => {
    const body = Buffer.from('{"zen":"Keep it logically awesome."}');
    const signature = SignedDelivery.sign(body);
    const digest = signature.slice("sha256=".length);

    assert.equal(deliveries.verify(signature, body), digest);
    assert.equal(deliveries.verify(`sha256=${digest.toUpperCase()}`, body), digest);
    assert.equal(deliveries.verify(`sha1=${digest}`, body), null);
    assert.equal(deliveries.verify("sha256=abcd", body), null);
    assert.equal(deliveries.verify(`${signature}00`, body), null);
    assert.equal(deliveries.verify(SignedDelivery.sign(body, Buffer.from("another secret")), body), null);
    assert.equal(deliveries.verify(signature, Buffer.from('{"zen":"changed"}')), null);
    assert.equal(GitHubDeliveries.isSignature(signature), true);
    assert.equal(GitHubDeliveries.isSignature(undefined), false);
  });

  it("reads a pull request, a review, checks, a commit status, an Actions run and an issue as bare notices", () => {
    const repository = { id: 123, full_name: "octo/hello", private: true };
    const pullRequest = { number: 45, title: "Secret", head: { sha: "a1" } };

    assert.deepEqual(Reading.of("pull_request", { action: "synchronize", number: 45, repository, pull_request: pullRequest }),
      Reading.notice({ kind: "pullRequest", pullRequest: 45, commit: "a1" }));
    assert.deepEqual(Reading.of("pull_request_review", { action: "submitted", review: { body: "Secret" }, repository, pull_request: pullRequest }),
      Reading.notice({ kind: "reviews", pullRequest: 45, commit: "a1" }));
    assert.deepEqual(Reading.of("check_run", { repository, check_run: { head_sha: "b2", pull_requests: [{ number: 7, base: { repo: { id: 123 } } }] } }),
      Reading.notice({ kind: "checks", pullRequest: 7, commit: "b2" }));
    assert.deepEqual(Reading.of("check_suite", { repository, check_suite: { head_sha: "c3", pull_requests: [] } }),
      Reading.notice({ kind: "checks", commit: "c3" }));
    assert.deepEqual(Reading.of("status", { repository, sha: "e5", state: "success" }), Reading.notice({ kind: "checks", commit: "e5" }));
    assert.deepEqual(Reading.of("workflow_run", { repository, workflow_run: { id: 98_765_432_100, head_sha: "d4" } }),
      Reading.notice({ kind: "run", commit: "d4", run: "98765432100" }));
    for (const action of ["closed", "reopened"])
      assert.deepEqual(Reading.of("issues", { action, repository, issue: { number: 9, title: "Secret" } }), Reading.notice({ kind: "issue", issue: 9 }));
    for (const action of ["opened", "edited", "labeled", "deleted"])
      assert.equal(deliveries.read("issues", Buffer.from(JSON.stringify({ action, repository, issue: { number: 9, title: "Secret" } }))), null, action);
  });

  it("names no pull request when a commit belongs to several, so the commit decides", () => {
    const run = { head_sha: "b2", pull_requests: [7, 8].map(t => ({ number: t, base: { repo: { id: 123 } } })) };
    assert.deepEqual(Reading.of("check_run", { repository: { id: 123 }, check_run: run }), Reading.notice({ kind: "checks", commit: "b2" }));
  });

  it("leaves out a pull request of another repository, such as the one a fork came from", () => {
    const other = { number: 9, base: { repo: { id: 456 } } };
    const own = { number: 7, base: { repo: { id: 123 } } };

    assert.deepEqual(Reading.of("check_run", { repository: { id: 123 }, check_run: { head_sha: "b2", pull_requests: [other] } }),
      Reading.notice({ kind: "checks", commit: "b2" }));
    assert.deepEqual(Reading.of("workflow_run", { repository: { id: 123 }, workflow_run: { id: 5, head_sha: "b2", pull_requests: [other, own] } }),
      Reading.notice({ kind: "run", commit: "b2", run: "5", pullRequest: 7 }));
  });

  it("reads a repository made private, moved or deleted, an installation that lost repositories, and a person who withdrew, as a change of access", () => {
    const reader = new ReadableRepositories("7", new Set(["123"]), new Set(["50"]));
    const strangers = new ReadableRepositories("8", new Set(["124"]), new Set(["51"]));
    const all = { repository: { id: 123 }, installation: { id: 50 }, sender: { id: 7 } };
    const changes = [["repository", "privatized"], ["repository", "transferred"], ["repository", "deleted"],
      ["installation", "deleted"], ["installation", "suspend"], ["installation_repositories", "removed"], ["github_app_authorization", "revoked"]];

    for (const [event, action] of changes) {
      const change = deliveries.read(event, Buffer.from(JSON.stringify({ action, ...all })));
      assert.equal(change instanceof AccessChange, true, `${event} ${action}`);
      if (change instanceof AccessChange)
        assert.deepEqual([change.affects("github.com", reader), change.affects("github.com", strangers), change.affects("git.example.com", reader)],
          [true, false, false], `${event} ${action}`);
    }
    for (const [event, action] of [["repository", "publicized"], ["installation", "created"], ["installation_repositories", "added"], ["github_app_authorization", "opened"]])
      assert.equal(deliveries.read(event, Buffer.from(JSON.stringify({ action, ...all }))), null);
  });

  it("takes a delivery signed with either of two secrets, so the secret can be replaced without losing one", () => {
    const body = Buffer.from("{}");
    const next = Buffer.from("the-next-webhook-secret-of-the-tests");
    const both = new GitHubDeliveries([SignedDelivery.SECRET, next]);

    assert.notEqual(both.verify(SignedDelivery.sign(body), body), null);
    assert.notEqual(both.verify(SignedDelivery.sign(body, next), body), null);
    assert.equal(both.verify(SignedDelivery.sign(body, Buffer.from("another secret")), body), null);
  });

  it("reads nothing from an event it doesn't follow or one without a repository, and refuses a body that isn't what it expects", () => {
    assert.equal(deliveries.read("ping", Buffer.from('{"zen":"z","repository":{"id":1}}')), null);
    assert.equal(deliveries.read("push", Buffer.from('{"after":"a","repository":{"id":1}}')), null);
    assert.equal(deliveries.read(undefined, Buffer.from('{"repository":{"id":1}}')), null);
    assert.equal(deliveries.read("issues", Buffer.from('{"installation":{"id":1}}')), null);
    assert.throws(() => deliveries.read("issues", Buffer.from("not json")), { name: "JsonException" });
    assert.throws(() => deliveries.read("issues", Buffer.from('{"repository":{"id":"1"}}')), { name: "JsonException" });
  });

  it("names the server it was made for", () => {
    const other = new GitHubDeliveries([SignedDelivery.SECRET], "git.example.com");
    assert.equal(Reading.of("status", { repository: { id: 5 }, sha: "a" }, other)["server"], "git.example.com");
  });
});
