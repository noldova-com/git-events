/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { vi } from "vitest";

import { GitHubAccess } from "../../src/access/github-access.ts";
import { LiveAdmission } from "../../src/live/live-admission.ts";
import { RelayLimits } from "../../src/settings/relay-limits.ts";
import { FakeGitHub } from "./fake-github.ts";
import { LiveApp } from "./live-app.ts";
import { ManualClock } from "./manual-clock.ts";

export class CheckStage {
  public readonly github: FakeGitHub = new FakeGitHub();
  public readonly admission: LiveAdmission = new LiveAdmission(new RelayLimits(), new ManualClock());
  private readonly apps: LiveApp[] = [];

  public connect(token: string = "t", accessTimeout?: number): LiveApp {
    const app = new LiveApp(new GitHubAccess(FakeGitHub.APP_ID, "github.com", this.github.address), this.admission, token, accessTimeout);
    this.apps.push(app);
    return app;
  }

  public checkAsync(token: string = "t"): Promise<LiveApp> {
    return this.connect(token).checkedAsync();
  }

  public async duringCheckAsync(act: (checking: LiveApp) => Promise<unknown> | void): Promise<LiveApp> {
    const { promise, resolve } = Promise.withResolvers<void>();
    const asked = this.github.waiting;
    this.github.gate = promise;
    const checking = this.connect();
    await vi.waitFor(() => {
      if (this.github.waiting === asked)
        throw new Error("The check hasn't asked GitHub yet.");
    }, { timeout: 20_000, interval: 5 });
    this.github.gate = null;
    await act(checking);
    resolve();
    return checking;
  }

  public async leaveDuringCheckAsync(): Promise<LiveApp> {
    const left = await this.duringCheckAsync(t => t.leave());
    return left.checkedAsync();
  }

  public leave(): void {
    for (const app of this.apps.splice(0))
      app.leave();
  }
}
