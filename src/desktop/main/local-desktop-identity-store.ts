import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

import { createUuidV7 } from "../../sync/uuid-v7.js";
import { renameWithRetry } from "./atomic-rename.js";

export interface LocalDesktopIdentity {
  userId: string;
  deviceId: string;
}

// The local user id keys every per-account directory, so two concurrent first
// launches must not mint two ids (the loser's data would look lost on restart).
const inFlight = new Map<string, Promise<LocalDesktopIdentity>>();

export class LocalDesktopIdentityStore {
  public constructor(private readonly path: string) {}

  public loadOrCreate(): Promise<LocalDesktopIdentity> {
    const pending = inFlight.get(this.path);
    if (pending) return pending;
    const next = this.#loadOrCreate().finally(() => inFlight.delete(this.path));
    inFlight.set(this.path, next);
    return next;
  }

  async #loadOrCreate(): Promise<LocalDesktopIdentity> {
    const existing = await this.#read();
    if (existing) return existing;
    const created: LocalDesktopIdentity = {
      userId: createUuidV7(),
      deviceId: createUuidV7(),
    };
    await mkdir(dirname(this.path), { recursive: true, mode: 0o700 });
    // Write-then-rename so a crash mid-write never leaves a truncated identity
    // file that would block every later launch.
    const temporary = `${this.path}.${randomUUID()}.tmp`;
    try {
      await writeFile(temporary, JSON.stringify(created), { mode: 0o600 });
      await renameWithRetry(temporary, this.path);
    } catch (error: unknown) {
      await rm(temporary, { force: true });
      throw error;
    }
    return created;
  }

  async #read(): Promise<LocalDesktopIdentity | undefined> {
    try {
      const parsed = JSON.parse(await readFile(this.path, "utf8")) as {
        userId?: unknown;
        deviceId?: unknown;
      };
      if (typeof parsed.userId === "string" && parsed.userId
        && typeof parsed.deviceId === "string" && parsed.deviceId) {
        return { userId: parsed.userId, deviceId: parsed.deviceId };
      }
      return undefined;
    } catch (error: unknown) {
      if (error instanceof Error && "code" in error
        && (error as NodeJS.ErrnoException).code === "ENOENT") {
        return undefined;
      }
      throw error;
    }
  }
}

export function localDesktopIdentityPath(userData: string): string {
  return join(userData, "local-desktop", "identity.json");
}
