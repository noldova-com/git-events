/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export const NoticeKind = {
  PullRequest: "pullRequest",
  Reviews: "reviews",
  Checks: "checks",
  Run: "run",
  Issue: "issue"
} as const;

export type NoticeKind = (typeof NoticeKind)[keyof typeof NoticeKind];
