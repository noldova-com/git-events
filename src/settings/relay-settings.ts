/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import "@noldova/context.core";
import { InvalidOperationException } from "@noldova/context.exceptions";

import { Resources } from "../resources.ts";

export class RelaySettings {
  public static readonly PORT: string = "GIT_EVENTS_PORT";
  public static readonly SECRETS: string = "GIT_EVENTS_SECRETS";
  public static readonly GITHUB_APP_ID: string = "GIT_EVENTS_GITHUB_APP_ID";
  public static readonly ADDRESS_HEADER: string = "GIT_EVENTS_ADDRESS_HEADER";
  public static readonly VERSION: string = "GIT_EVENTS_VERSION";
  public static readonly WEBHOOK_SECRET_FILE: string = "github-webhook-secret";
  private static readonly DIGITS: RegExp = /^[1-9][0-9]*$/u;
  private static readonly MAXIMUM_PORT: number = 65_535;
  private static readonly DEFAULT_PORT: number = 8080;
  private static readonly DEFAULT_VERSION: string = "0.0.0-dev";

  public readonly port: number;
  public readonly githubAppId: string;
  public readonly githubWebhookSecrets: readonly Buffer[];
  public readonly addressHeader: string;
  public readonly version: string;

  public constructor(port: number, githubAppId: string, githubWebhookSecrets: readonly Buffer[], addressHeader: string,
    version: string) {
    this.port = port;
    this.githubAppId = githubAppId;
    this.githubWebhookSecrets = githubWebhookSecrets;
    this.addressHeader = addressHeader;
    this.version = version;
  }

  public static read(environment: NodeJS.ProcessEnv): RelaySettings {
    const port = environment[RelaySettings.PORT];
    const version = environment[RelaySettings.VERSION];
    const secrets = RelaySettings.secretsOf(path.join(RelaySettings.required(environment, RelaySettings.SECRETS), RelaySettings.WEBHOOK_SECRET_FILE));
    return new RelaySettings(Object.isUndefined(port) ? RelaySettings.DEFAULT_PORT : RelaySettings.portOf(port),
      RelaySettings.appIdOf(environment), secrets,
      RelaySettings.required(environment, RelaySettings.ADDRESS_HEADER).toLowerCase(), Object.isUndefined(version) ? RelaySettings.DEFAULT_VERSION : version);
  }

  private static secretsOf(file: string): readonly Buffer[] {
    const secrets = readFileSync(file, "utf8").split("\n").map(t => t.trim()).filter(t => t !== "");
    if (secrets.length === 0 || secrets.length > Resources.maximumSecrets || secrets.some(t => t.length < Resources.minimumSecret))
      throw new InvalidOperationException(Resources.invalidSecret);
    return secrets.map(t => Buffer.from(t, "utf8"));
  }

  private static portOf(text: string): number {
    const port = text === "0" ? 0 : RelaySettings.DIGITS.test(text) ? Number(text) : Number.NaN;
    if (!(port <= RelaySettings.MAXIMUM_PORT))
      throw new InvalidOperationException(`${Resources.invalidSetting}${RelaySettings.PORT}`);
    return port;
  }

  private static appIdOf(environment: NodeJS.ProcessEnv): string {
    const appId = RelaySettings.required(environment, RelaySettings.GITHUB_APP_ID);
    if (!RelaySettings.DIGITS.test(appId))
      throw new InvalidOperationException(`${Resources.invalidSetting}${RelaySettings.GITHUB_APP_ID}`);
    return appId;
  }

  private static required(environment: NodeJS.ProcessEnv, name: string): string {
    const value = environment[name];
    if (Object.isUndefined(value) || value.trim() === "")
      throw new InvalidOperationException(`${Resources.missingSetting}${name}`);
    return value;
  }
}
