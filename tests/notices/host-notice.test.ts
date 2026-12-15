/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import assert from "node:assert/strict";

import { describe, it } from "vitest";

import { HostNotice } from "../../src/notices/host-notice.ts";
import { NoticeKind } from "../../src/notices/notice-kind.ts";

describe("HostNotice", () => {
  it("writes only the version, server, repository id, kind, pull request, commit, run and issue", () => {
    assert.deepEqual(new HostNotice("github.com", "123", NoticeKind.Checks, 45, "abc123").toJson(),
      { v: 1, server: "github.com", repository: "123", kind: "checks", pullRequest: 45, commit: "abc123", run: null, issue: null });
    assert.deepEqual(new HostNotice("github.com", "9", NoticeKind.Run, null, "def", "77", 8).toJson(),
      { v: 1, server: "github.com", repository: "9", kind: "run", pullRequest: null, commit: "def", run: "77", issue: 8 });
  });
});
