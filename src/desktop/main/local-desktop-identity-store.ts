import { readFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";

import { createUuidV7 } from "../../sync/uuid-v7.js";
import { writeFileDurably } from "./sync/durable-file-write.js";

export interface LocalDesktopIdentity {
  userId: string;
  deviceId: string;
}

/** What else on this computer tells whose data it holds, for when identity.json is lost. */
export interface LocalDesktopIdentityEvidence {
  recover(): Promise<LocalDesktopIdentity | undefined>;
  /** Saved data exists, but nothing says which user id it belongs to. */
  holdsUnclaimedData(): Promise<boolean>;
}

const UNRECOVERABLE_IDENTITY =
  "本机身份文件已损坏，无法确认已保存的数据属于哪个工作区。数据没有被改动，请从备份恢复 Coolto 数据文件夹中的 local-desktop/identity.json 后重新启动。";

// The local user id keys every per-account directory, so two concurrent first
// launches must not mint two ids (the loser's data would look lost on restart).
const inFlight = new Map<string, Promise<LocalDesktopIdentity>>();

export class LocalDesktopIdentityStore {
  /** A second copy in its own directory; the ids are random and are not a secret. */
  readonly #copyPath: string;

  public constructor(
    private readonly path: string,
    private readonly evidence?: LocalDesktopIdentityEvidence,
  ) {
    this.#copyPath = join(`${dirname(path)}-copy`, basename(path));
  }

  public loadOrCreate(): Promise<LocalDesktopIdentity> {
    const pending = inFlight.get(this.path);
    if (pending) return pending;
    const next = this.#loadOrCreate().finally(() => inFlight.delete(this.path));
    inFlight.set(this.path, next);
    return next;
  }

  async #loadOrCreate(): Promise<LocalDesktopIdentity> {
    let stored: LocalDesktopIdentity | "missing" | "damaged";
    try {
      stored = await readIdentity(this.path);
    } catch (error: unknown) {
      // Locked or refused for now (antivirus, a backup tool): the copy names the same user.
      const copy = await this.#readCopy();
      if (copy) return copy;
      throw error;
    }
    if (typeof stored === "object") {
      await this.#keepCopy(stored);
      return stored;
    }
    // A new id would open an empty workspace beside the user's data, so mint one only
    // when nothing on this computer says who the data belongs to.
    const known = await this.#readCopy() ?? await this.evidence?.recover();
    if (!known && stored === "damaged" && await this.evidence?.holdsUnclaimedData()) {
      throw new Error(UNRECOVERABLE_IDENTITY);
    }
    const identity = known ?? { userId: createUuidV7(), deviceId: createUuidV7() };
    await writeFileDurably(this.path, JSON.stringify(identity));
    await this.#keepCopy(identity);
    return identity;
  }

  async #readCopy(): Promise<LocalDesktopIdentity | undefined> {
    const copy = await readIdentity(this.#copyPath).catch(() => undefined);
    return typeof copy === "object" ? copy : undefined;
  }

  /** The copy is a safety net: failing to write it must not stop the launch. */
  async #keepCopy(identity: LocalDesktopIdentity): Promise<void> {
    const copy = await this.#readCopy();
    if (copy?.userId === identity.userId && copy.deviceId === identity.deviceId) return;
    await writeFileDurably(this.#copyPath, JSON.stringify(identity)).catch(() => undefined);
  }
}

async function readIdentity(path: string): Promise<LocalDesktopIdentity | "missing" | "damaged"> {
  let content: string;
  try {
    content = await readFile(path, "utf8");
  } catch (error: unknown) {
    if (error instanceof Error && "code" in error &&
        (error as NodeJS.ErrnoException).code === "ENOENT") return "missing";
    throw error;
  }
  try {
    const parsed = JSON.parse(content) as { userId?: unknown; deviceId?: unknown } | null;
    if (typeof parsed?.userId === "string" && parsed.userId
      && typeof parsed.deviceId === "string" && parsed.deviceId) {
      return { userId: parsed.userId, deviceId: parsed.deviceId };
    }
  } catch { /* Not JSON: damaged. */ }
  return "damaged";
}

export function localDesktopIdentityPath(userData: string): string {
  return join(userData, "local-desktop", "identity.json");
}
