/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { describe, it } from "vitest";

import { RelaySettings } from "../../src/settings/relay-settings.ts";
import { SystemClock } from "../../src/settings/system-clock.ts";

describe("RelaySettings", () => {
  const secrets = mkdtempSync(path.join(tmpdir(), "git-events-"));
  writeFileSync(path.join(secrets, "github-webhook-secret"), `${"a".repeat(32)}\n`);

  it("reads the port, app id, version and the webhook secret's file, with defaults for the optional ones", () => {
    const full = RelaySettings.read({ GIT_EVENTS_PORT: "9000", GIT_EVENTS_SECRETS: secrets, GIT_EVENTS_GITHUB_APP_ID: "42", GIT_EVENTS_ADDRESS_HEADER: "X-Forwarded-For",
      GIT_EVENTS_VERSION: "1.0.0" });
    const plain = RelaySettings.read({ GIT_EVENTS_SECRETS: secrets, GIT_EVENTS_GITHUB_APP_ID: "42", GIT_EVENTS_ADDRESS_HEADER: "X-Forwarded-For" });

    assert.deepEqual([full.port, full.githubAppId, full.githubWebhookSecrets.map(String), full.addressHeader, full.version],
      [9000, "42", ["a".repeat(32)], "x-forwarded-for", "1.0.0"]);
    assert.deepEqual([plain.port, plain.version], [8080, "0.0.0-dev"]);
  });

  it("refuses a missing or blank required setting", () => {
    const full = { GIT_EVENTS_SECRETS: secrets, GIT_EVENTS_GITHUB_APP_ID: "42", GIT_EVENTS_ADDRESS_HEADER: "X-Forwarded-For" };

    for (const name of ["GIT_EVENTS_SECRETS", "GIT_EVENTS_GITHUB_APP_ID", "GIT_EVENTS_ADDRESS_HEADER"])
      for (const value of [undefined, " "])
        assert.throws(() => RelaySettings.read({ ...full, [name]: value }), { message: `A required setting is missing: ${name}` });
  });

  it("takes one or two long webhook secrets, and refuses none, a short one or a third", () => {
    const folder = mkdtempSync(path.join(tmpdir(), "git-events-"));
    const environment = { GIT_EVENTS_SECRETS: folder, GIT_EVENTS_GITHUB_APP_ID: "42", GIT_EVENTS_ADDRESS_HEADER: "X-Forwarded-For" };
    const [first, second] = ["a".repeat(32), "b".repeat(40)];
    const write = writeFileSync.bind(null, path.join(folder, "github-webhook-secret"));

    write(`${first}\r\n\n ${second}\n`);
    assert.deepEqual(RelaySettings.read(environment).githubWebhookSecrets.map(String), [first, second]);
    for (const content of [" \n", "a".repeat(31), `${first}\nshort`, `${first}\n${second}\n${first}`]) {
      write(content);
      assert.throws(() => RelaySettings.read(environment), { message: "The webhook secret's file must hold one or two lines of at least 32 characters." });
    }
  });

  it("takes port 0, and refuses a port or app id that isn't a number it can use", () => {
    const base = { GIT_EVENTS_SECRETS: secrets, GIT_EVENTS_GITHUB_APP_ID: "42", GIT_EVENTS_ADDRESS_HEADER: "X-Forwarded-For" };

    assert.equal(RelaySettings.read({ ...base, GIT_EVENTS_PORT: "0" }).port, 0);
    assert.equal(RelaySettings.read({ ...base, GIT_EVENTS_PORT: "65535" }).port, 65_535);
    for (const port of ["web", "65536", "-1", "80a", ""])
      assert.throws(() => RelaySettings.read({ ...base, GIT_EVENTS_PORT: port }), { message: "A setting isn't a number the relay can use: GIT_EVENTS_PORT" });
    assert.throws(() => RelaySettings.read({ ...base, GIT_EVENTS_GITHUB_APP_ID: "42/../x" }),
      { message: "A setting isn't a number the relay can use: GIT_EVENTS_GITHUB_APP_ID" });
  });
});

describe("SystemClock", () => {
  it("reads the system's time", () => {
    const before = Date.now();
    assert.equal(new SystemClock().now() >= before, true);
  });
});
