/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { ReadableRepositories } from "../access/readable-repositories.ts";

export class AccessChange {
  public readonly server: string;
  private readonly repository: string | null;
  private readonly installation: string | null;
  private readonly user: string | null;

  private constructor(server: string, repository: string | null, installation: string | null, user: string | null) {
    this.server = server;
    this.repository = repository;
    this.installation = installation;
    this.user = user;
  }

  public static ofRepository(server: string, repository: string): AccessChange {
    return new AccessChange(server, repository, null, null);
  }

  public static ofInstallation(server: string, installation: string): AccessChange {
    return new AccessChange(server, null, installation, null);
  }

  public static ofUser(server: string, user: string): AccessChange {
    return new AccessChange(server, null, null, user);
  }

  public affects(server: string, readable: ReadableRepositories): boolean {
    return server === this.server && (readable.user === this.user || (!Object.isNull(this.repository) && readable.ids.has(this.repository))
      || (!Object.isNull(this.installation) && readable.installations.has(this.installation)));
  }
}
