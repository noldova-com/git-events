/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { ReadableRepositories } from "../../src/access/readable-repositories.ts";
import type { LiveAdmission } from "../../src/live/live-admission.ts";
import type { LiveCheck } from "../../src/live/live-check.ts";
import { LiveGrant } from "../../src/live/live-grant.ts";
import type { LiveRefusal } from "../../src/live/live-refusal.ts";

export class CheckedConnection {
  private readonly admission: LiveAdmission;
  private readonly check: LiveCheck;

  public answer: LiveGrant | LiveRefusal | null = null;
  public closes: number = 0;

  public constructor(admission: LiveAdmission, token: string = "t") {
    const check = admission.startCheck("a", "github.com", token);
    if (Object.isNull(check))
      throw new Error("The check got no place.");
    this.admission = admission;
    this.check = check;
  }

  public static joined(admission: LiveAdmission, readable: ReadableRepositories, token: string = "t"): CheckedConnection {
    return new CheckedConnection(admission, token).find(readable);
  }

  public static readableOf(user: string, ids: readonly string[]): ReadableRepositories {
    return new ReadableRepositories(user, new Set(ids), new Set(["50"]));
  }

  public get allowed(): string {
    return this.answer instanceof LiveGrant ? ["1", "2", "3"].filter(t => this.answer instanceof LiveGrant && this.answer.allows(t)).join() : String(this.answer?.code);
  }

  public find(readable: ReadableRepositories): this {
    this.answer = this.admission.join(this.check, "github.com", readable, () => {
      this.closes++;
    });
    this.admission.endCheck(this.check);
    return this;
  }

  public refuse(): this {
    this.admission.refuse(this.check);
    this.admission.endCheck(this.check);
    return this;
  }

  public leave(): void {
    if (this.answer instanceof LiveGrant)
      this.admission.part(this.answer);
  }
}
