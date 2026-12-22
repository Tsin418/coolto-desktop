import type { SyncEntityType } from "../../../sync/types.js";
import type { LocalSyncStore } from "./local-sync-store.js";
import type { LocalEntity } from "./local-sync-types.js";

type Lister = Pick<LocalSyncStore, "listEntities"> & Partial<Pick<LocalSyncStore, "listReadableEntities">>;

/**
 * The records of one kind that are not deleted. One that cannot be decrypted is left out, so it
 * does not take the others with it; UnreadableRecordsNotice tells the user how many are missing.
 */
export function liveEntities(store: Lister, entityType: SyncEntityType): LocalEntity[] {
  return readableEntities(store, entityType).filter((entity) => entity.operation !== "delete");
}

/** The same with the deleted ones. */
export function readableEntities(store: Lister, entityType: SyncEntityType): LocalEntity[] {
  return store.listReadableEntities?.(entityType).entities ?? store.listEntities(entityType);
}

/** Leaves out a record that decrypts, but whose content is not what this version understands. */
export function readEach<T>(entities: readonly LocalEntity[], read: (entity: LocalEntity) => T): T[] {
  return entities.flatMap((entity) => {
    try { return [read(entity)]; } catch { return []; }
  });
}

/** A linked record that cannot be read counts as missing for the record that names it. */
export function findReadable(
  store: Pick<LocalSyncStore, "getEntity">, entityType: SyncEntityType, id: string,
): LocalEntity | undefined {
  try { return store.getEntity(entityType, id); } catch { return undefined; }
}
