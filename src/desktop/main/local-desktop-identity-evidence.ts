import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

import type { StoredAuthSession } from "../../auth/session-store.js";
import { LOCAL_DESKTOP_ORIGIN } from "../../local-desktop.js";
import { syncScopeKey } from "../../privacy/local-scope.js";
import { createUuidV7 } from "../../sync/uuid-v7.js";
import {
  LocalDesktopIdentityStore,
  localDesktopIdentityPath,
  type LocalDesktopIdentity,
} from "./local-desktop-identity-store.js";
import { SYNC_DATABASE_FILE } from "./sync/sync-directory.js";

interface LocalDatabase {
  directoryName: string;
  hasRows: boolean;
  /** The profile row is keyed by the user id, which is stored in the clear. */
  profileOwners: string[];
  changedAt: string;
}

/**
 * The identity store with two sources to recover the user id from: the login saved on every
 * launch, then the local databases. A database directory is named by a hash of its user id,
 * so an id found inside one is proven before it is used; an account of another origin is not
 * mistaken for the local workspace.
 */
export function createLocalDesktopIdentityStore(
  userData: string,
  loadSession: () => Promise<StoredAuthSession | undefined>,
): LocalDesktopIdentityStore {
  return new LocalDesktopIdentityStore(localDesktopIdentityPath(userData), {
    recover: async () =>
      await sessionIdentity(loadSession) ?? await databaseIdentity(userData),
    holdsUnclaimedData: async () => (await localDatabases(userData))
      .some((database) => database.hasRows && database.profileOwners.length === 0),
  });
}

async function sessionIdentity(
  loadSession: () => Promise<StoredAuthSession | undefined>,
): Promise<LocalDesktopIdentity | undefined> {
  const user = (await loadSession().catch(() => undefined))?.currentUser;
  return user?.id && user.deviceId ? { userId: user.id, deviceId: user.deviceId } : undefined;
}

async function databaseIdentity(userData: string): Promise<LocalDesktopIdentity | undefined> {
  const [latest] = (await localDatabases(userData))
    .flatMap((database) => database.profileOwners
      .filter((id) => syncScopeKey(LOCAL_DESKTOP_ORIGIN, id) === database.directoryName)
      .map((userId) => ({ userId, changedAt: database.changedAt })))
    .sort((left, right) => right.changedAt.localeCompare(left.changedAt));
  // The device id names no directory, so a new one loses nothing.
  return latest ? { userId: latest.userId, deviceId: createUuidV7() } : undefined;
}

async function localDatabases(userData: string): Promise<LocalDatabase[]> {
  const root = join(userData, "sync");
  const entries = await readdir(root, { withFileTypes: true }).catch(() => []);
  return entries.filter((entry) => entry.isDirectory()).flatMap((entry) => {
    const summary = readDatabase(join(root, entry.name, SYNC_DATABASE_FILE));
    return summary ? [{ directoryName: entry.name, ...summary }] : [];
  });
}

function readDatabase(path: string): Omit<LocalDatabase, "directoryName"> | undefined {
  let database: DatabaseSync | undefined;
  try {
    database = new DatabaseSync(path, { readOnly: true });
    const latest = database.prepare("SELECT MAX(changed_at) AS changedAt FROM sync_entities")
      .get() as { changedAt: string | null };
    const profiles = database.prepare(
      "SELECT entity_id AS id FROM sync_entities WHERE entity_type = 'user_profile'",
    ).all() as Array<{ id: string }>;
    return {
      hasRows: latest.changedAt !== null,
      profileOwners: profiles.map((row) => row.id),
      changedAt: latest.changedAt ?? "",
    };
  } catch {
    return undefined; // No database here, or not one this version can read.
  } finally {
    database?.close();
  }
}
