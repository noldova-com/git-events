/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { type ChildProcessByStdio, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Readable } from "node:stream";

import "@noldova/context.core";
import { FakeGitHub } from "./fake-github.ts";
import { SignedDelivery } from "./signed-delivery.ts";

export class RunningRelay {
  private readonly child: ChildProcessByStdio<null, Readable, Readable>;
  private readonly ended: Promise<unknown>;
  private readonly started: PromiseWithResolvers<string> = Promise.withResolvers<string>();
  private text: string = "";

  public constructor(api: string | null) {
    const secrets = mkdtempSync(path.join(tmpdir(), "git-events-"));
    writeFileSync(path.join(secrets, "github-webhook-secret"), SignedDelivery.SECRET);
    this.child = spawn(process.execPath, Object.isNull(api) ? ["--max-old-space-size=1400", "src/main.ts"] : ["tests/fixtures/test-relay.ts", api], { stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, GIT_EVENTS_PORT: "0",
      GIT_EVENTS_SECRETS: secrets, GIT_EVENTS_GITHUB_APP_ID: FakeGitHub.APP_ID,
      GIT_EVENTS_ADDRESS_HEADER: "X-Forwarded-For" } });
    this.ended = once(this.child, "close");
    this.child.stdout.on("data", t => this.read(String(t)));
    this.child.stderr.on("data", t => this.read(String(t)));
    this.child.on("close", () => this.started.reject(new Error(`The relay stopped: ${this.text}`)));
  }

  public get output(): string {
    return this.text;
  }

  public portAsync(): Promise<string> {
    return this.started.promise;
  }

  public async stopAsync(): Promise<void> {
    this.child.kill("SIGTERM");
    await this.ended;
  }

  private read(text: string): void {
    this.text += text;
    const port = /port ([0-9]+)/u.exec(this.text)?.[1];
    if (!Object.isUndefined(port))
      this.started.resolve(port);
  }
}
