import { randomUUID } from "node:crypto";
import { copyFile, link, mkdir, open, readdir, rm, stat } from "node:fs/promises";
import { join } from "node:path";

import { MaterialDamagedError } from "./material-damaged-error.js";
import { renameMaterialPath } from "./material-fs-retry.js";
import type { MaterialCatalogEntry, MaterialStoredRecord } from "./material-repository.js";
import { readMaterialEncrypted, writeMaterialEncrypted } from "./material-repository-crypto.js";
import { normalizeMaterialRecord, toMaterialCatalogEntry } from "./material-repository-helpers.js";
import { materialOwnerRootLockPath, withMaterialRootLock } from "./material-root-lock.js";
import { isMaterialDataProperty, isMaterialRecord, isSafeOpaqueId } from "./material-types.js";

interface CommitMarker { schema: "material.repository.commit"; version: 1; generation: string; previousGeneration: string | null; }
const COMMIT_KEYS = ["schema", "version", "generation", "previousGeneration"] as const;

/** The materials one save reads and changes; the files of every other material stay as they are. */
export interface MaterialChanges {
  /** Undefined for a material that is not there or cannot be read. */
  get(materialId: string): Promise<MaterialStoredRecord | undefined>;
  set(record: MaterialStoredRecord): void;
  delete(materialId: string): void;
}

/** COW generations are published only by a marker; a root lock serializes every reader, writer, and cleanup. */
export class MaterialGenerationStore {
  #generation: string | undefined;
  #catalog = new Map<string, MaterialCatalogEntry>();
  /** Records found "processing" by this store's first load: crash leftovers, not live OCR jobs. */
  #interrupted: Set<string> | undefined;
  readonly #lock: string;

  public constructor(private readonly root: string, private readonly key: Buffer, private readonly ownerId: string, private readonly aad: (value: string) => string) {
    this.#lock = materialOwnerRootLockPath(root);
  }
  public async load(): Promise<void> { await this.#withRootLock(() => this.#load()); }
  public async list(): Promise<MaterialCatalogEntry[]> { return this.#read(() => [...this.#catalog.values()].map(toMaterialCatalogEntry)); }
  public async get(materialId: string): Promise<MaterialStoredRecord | undefined> { return this.#read(() => {
    const entry = this.#catalog.get(materialId.trim());
    return entry ? this.#readRecord(entry) : undefined;
  }); }
  public async records(): Promise<Map<string, MaterialStoredRecord>> { return this.#read(() => this.#records()); }
  public async transaction<T>(operation: (changes: MaterialChanges) => T | Promise<T>): Promise<T> {
    return this.#withRootLock(async () => {
      await this.#load();
      const changed = new Map<string, MaterialStoredRecord | null>();
      const read = new Map<string, MaterialStoredRecord | undefined>();
      const result = await operation({
        get: async (id) => {
          if (changed.has(id)) return changed.get(id) ?? undefined;
          if (!read.has(id)) read.set(id, await this.#readable(id));
          return read.get(id);
        },
        set: (record) => { changed.set(record.asset.identity.materialId, record); },
        delete: (id) => { changed.set(id, null); },
      });
      const deleted = [...changed].some(([id, record]) => !record && this.#catalog.has(id));
      await this.#commit(changed);
      if (deleted) await this.#dropDeleted();
      return result;
    });
  }
  public async clear(): Promise<void> {
    await this.#withRootLock(async () => { this.#catalog.clear(); this.#generation = undefined; this.#interrupted?.clear(); await rm(this.root, { recursive: true, force: true, maxRetries: 5 }); });
  }

  async #read<T>(operation: () => T | Promise<T>): Promise<T> {
    return this.#withRootLock(async () => { await this.#load(); return operation(); });
  }
  async #load(): Promise<void> {
    await mkdir(this.root, { recursive: true });
    this.#generation = undefined;
    this.#catalog.clear();
    let marker: CommitMarker | undefined;
    try { marker = await this.#readCommit(); }
    catch (error: unknown) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      await this.#migrateLegacy();
      try { await this.#readCommit(); await this.#cleanupInactive(); await this.#cleanupLegacy(); }
      catch (afterMigration: unknown) {
        if ((afterMigration as NodeJS.ErrnoException).code !== "ENOENT") throw afterMigration;
        await this.#cleanupUncommitted();
      }
      this.#recoverProcessing();
      return;
    }
    try { await this.#activate(marker); }
    catch (error) {
      if (!marker.previousGeneration) throw error;
      await this.#activate({ ...marker, generation: marker.previousGeneration, previousGeneration: null });
      await writeMaterialEncrypted(join(this.root, "commit.enc"), {
        schema: "material.repository.commit", version: 1, generation: marker.previousGeneration, previousGeneration: null,
      } satisfies CommitMarker, this.key, this.aad("commit"));
    }
    await this.#cleanupInactive();
    await this.#cleanupLegacy();
    const started = !this.#interrupted, fallback = marker.previousGeneration;
    this.#recoverProcessing();
    if (!started || !fallback || fallback === this.#generation) return;
    const files = await readdir(join(this.root, "generations", fallback, "raw")).catch(() => []);
    if (files.some((name) => !this.#catalog.has(name.replace(/\.bin$/u, "")))) await this.#dropDeleted();
  }
  /** Saves the same state once more, so the fallback is without the deleted material too. What fails here is done at the next start. */
  async #dropDeleted(): Promise<void> { await this.#commit(new Map()).catch(() => undefined); }
  async #records(): Promise<Map<string, MaterialStoredRecord>> {
    const records = new Map<string, MaterialStoredRecord>();
    for (const entry of this.#catalog.values()) records.set(entry.asset.identity.materialId, await this.#readRecord(entry));
    return records;
  }
  async #readable(id: string): Promise<MaterialStoredRecord | undefined> {
    const entry = this.#catalog.get(id);
    try { return entry && await this.#readRecord(entry); }
    catch (error: unknown) { if (error instanceof MaterialDamagedError) return undefined; throw error; }
  }
  /**
   * Null drops a material. One that is not named moves on as the files it is: a save writes no
   * other material again, and a damaged one neither fails the save nor gets lost by it.
   */
  async #commit(changed: ReadonlyMap<string, MaterialStoredRecord | null>): Promise<void> {
    const generation = `gen-${randomUUID()}`;
    const staging = join(this.root, "staging", generation);
    const destination = join(this.root, "generations", generation);
    const catalog = new Map<string, MaterialCatalogEntry>();
    try {
      for (const id of new Set([...this.#catalog.keys(), ...changed.keys()])) {
        const record = changed.get(id);
        if (record) {
          const normalized = normalizeMaterialRecord(record);
          await this.#writeRecord(staging, normalized);
          catalog.set(id, toMaterialCatalogEntry(normalized));
        } else if (record === undefined) {
          await this.#keepRecord(staging, id);
          catalog.set(id, this.#catalog.get(id)!);
        }
      }
      await writeMaterialEncrypted(join(staging, "catalog.enc"), [...catalog.values()], this.key, this.aad("catalog"));
      await mkdir(join(this.root, "generations"), { recursive: true });
      await renameMaterialPath(staging, destination);
      await writeMaterialEncrypted(join(this.root, "commit.enc"), {
        schema: "material.repository.commit", version: 1, generation, previousGeneration: this.#generation ?? null,
      } satisfies CommitMarker, this.key, this.aad("commit"));
      this.#generation = generation;
      this.#catalog = catalog;
      // The new catalog was written from the recovered view, so the recovery is now on disk.
      this.#interrupted?.clear();
      await this.#cleanupInactive();
    } catch (error) {
      await rm(staging, { recursive: true, force: true }).catch(() => undefined);
      throw error;
    }
  }
  async #activate(marker: CommitMarker): Promise<void> { this.#catalog = await this.#readCatalog(marker.generation); this.#generation = marker.generation; }
  async #readCommit(): Promise<CommitMarker> {
    const value = await readMaterialEncrypted(join(this.root, "commit.enc"), this.key, this.aad("commit"));
    if (!isMaterialRecord(value) || !strictKeys(value, COMMIT_KEYS) || value.schema !== "material.repository.commit" || value.version !== 1
      || !isSafeOpaqueId(value.generation) || (value.previousGeneration !== null && !isSafeOpaqueId(value.previousGeneration))) throw new Error("Material repository commit marker is malformed");
    return { schema: value.schema, version: value.version, generation: value.generation, previousGeneration: value.previousGeneration };
  }
  async #readCatalog(generation: string): Promise<Map<string, MaterialCatalogEntry>> {
    const root = join(this.root, "generations", generation);
    const value = await readMaterialEncrypted(join(root, "catalog.enc"), this.key, this.aad("catalog"));
    if (!Array.isArray(value)) throw new Error("Material catalog is malformed");
    const catalog = new Map<string, MaterialCatalogEntry>();
    for (const entry of value) {
      const normalized = toMaterialCatalogEntry(entry as MaterialCatalogEntry);
      const id = normalized.asset.identity.materialId;
      if (normalized.asset.identity.ownerId !== this.ownerId || catalog.has(id) || !await regular(join(root, "records", `${id}.enc`)) || !await regular(join(root, "raw", `${id}.bin`))) throw new Error("Material generation is incomplete");
      catalog.set(id, normalized);
    }
    return catalog;
  }
  async #readRecord(entry: MaterialCatalogEntry): Promise<MaterialStoredRecord> {
    try { return await this.#decodeRecord(entry); } catch (error: unknown) { throw MaterialDamagedError.from(error); }
  }
  async #decodeRecord(entry: MaterialCatalogEntry): Promise<MaterialStoredRecord> {
    if (!this.#generation) throw new Error("Material repository has no active generation");
    const root = join(this.root, "generations", this.#generation);
    const id = entry.asset.identity.materialId;
    const body = await readMaterialEncrypted(join(root, "records", `${id}.enc`), this.key, this.aad(id));
    const bytes = await readMaterialEncrypted(join(root, "raw", `${id}.bin`), this.key, this.aad(`${id}:raw`), true);
    if (!isMaterialRecord(body) || !(bytes instanceof Uint8Array)) throw new Error("Material repository record is malformed");
    return normalizeMaterialRecord({ ...body as Omit<MaterialStoredRecord, "bytes">, asset: entry.asset, bytes, lifecycleStatus: entry.lifecycleStatus, classification: entry.classification, lastError: entry.lastError });
  }
  async #writeRecord(root: string, record: MaterialStoredRecord): Promise<void> {
    const { bytes, ...body } = record;
    const id = record.asset.identity.materialId;
    await writeMaterialEncrypted(join(root, "records", `${id}.enc`), body, this.key, this.aad(id));
    await writeMaterialEncrypted(join(root, "raw", `${id}.bin`), bytes, this.key, this.aad(`${id}:raw`));
  }
  /** A stored file is only ever replaced, never changed in place, so two generations can share it. */
  async #keepRecord(staging: string, id: string): Promise<void> {
    for (const file of [["records", `${id}.enc`], ["raw", `${id}.bin`]] as const) {
      const source = join(this.root, "generations", this.#generation!, ...file), target = join(staging, ...file);
      await mkdir(join(staging, file[0]), { recursive: true });
      // Not every disk knows links (exFAT, some network drives).
      await link(source, target).catch(async () => {
        await copyFile(source, target);
        const handle = await open(target, "r+");
        try { await handle.sync(); } finally { await handle.close(); }
      });
    }
  }
  async #migrateLegacy(): Promise<void> {
    let value: unknown;
    try { value = await readMaterialEncrypted(join(this.root, "catalog.enc"), this.key, this.aad("catalog")); }
    catch (error: unknown) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return; throw error; }
    if (!Array.isArray(value)) throw new Error("Material catalog is malformed");
    const records = new Map<string, MaterialStoredRecord>();
    for (const item of value) try {
      const entry = toMaterialCatalogEntry(item as MaterialCatalogEntry);
      if (entry.asset.identity.ownerId !== this.ownerId) continue;
      const id = entry.asset.identity.materialId;
      const body = await readMaterialEncrypted(join(this.root, "records", `${id}.enc`), this.key, this.aad(id));
      const bytes = await readMaterialEncrypted(join(this.root, "raw", `${id}.bin`), this.key, this.aad(`${id}:raw`), true);
      if (isMaterialRecord(body) && bytes instanceof Uint8Array && legacyMatches(body, entry)) records.set(id, normalizeMaterialRecord({ ...body as Omit<MaterialStoredRecord, "bytes">, asset: entry.asset, bytes, lifecycleStatus: entry.lifecycleStatus, classification: entry.classification, lastError: entry.lastError }));
    } catch { continue; }
    await this.#commit(records);
    await this.#cleanupLegacy();
  }
  async #cleanupInactive(): Promise<void> {
    await removeChildren(join(this.root, "staging"), () => true);
    const keep = new Set<string>([this.#generation ?? ""]);
    try { const marker = await this.#readCommit(); if (marker.previousGeneration) keep.add(marker.previousGeneration); } catch { return; }
    await removeChildren(join(this.root, "generations"), (name) => !keep.has(name));
  }
  async #cleanupUncommitted(): Promise<void> { await removeChildren(join(this.root, "staging"), () => true); await removeChildren(join(this.root, "generations"), () => true); }
  async #cleanupLegacy(): Promise<void> { await Promise.all([rm(join(this.root, "catalog.enc"), { force: true }), rm(join(this.root, "records"), { recursive: true, force: true }), rm(join(this.root, "raw"), { recursive: true, force: true })]); }
  /**
   * Only the first load can tell a crash leftover from a live job: later loads see "processing"
   * written by this process's own OCR run, which must read back as processing and stay on disk.
   */
  #recoverProcessing(): void {
    this.#interrupted ??= new Set([...this.#catalog.values()]
      .filter((entry) => entry.lifecycleStatus === "processing").map((entry) => entry.asset.identity.materialId));
    if (this.#interrupted.size === 0) return;
    const interrupted = this.#interrupted;
    this.#catalog = new Map([...this.#catalog.entries()].map(([id, entry]) => entry.lifecycleStatus === "processing" && interrupted.has(id)
      ? [id, { ...entry, lifecycleStatus: "queued", lastError: "OCR interrupted; queued for retry", asset: { ...entry.asset, processing: { status: "unprocessed", ocr: entry.asset.processing.ocr } } }]
      : [id, entry]));
  }
  async #withRootLock<T>(operation: () => Promise<T>): Promise<T> {
    return withMaterialRootLock(this.#lock, operation);
  }
}

function strictKeys(value: Record<string, unknown>, keys: readonly string[]): boolean { return keys.every((key) => Object.hasOwn(value, key) && isMaterialDataProperty(value, key)) && Reflect.ownKeys(value).every((key) => typeof key === "string" && keys.includes(key) && isMaterialDataProperty(value, key)); }
function legacyMatches(body: Record<string, unknown>, entry: MaterialCatalogEntry): boolean { return body.lifecycleStatus === entry.lifecycleStatus && (body.classification ?? "unclassified") === entry.classification && body.lastError === entry.lastError && JSON.stringify(body.relations) === JSON.stringify(entry.relations); }
async function regular(path: string): Promise<boolean> { try { return (await stat(path)).isFile(); } catch { return false; } }
async function removeChildren(path: string, shouldRemove: (name: string) => boolean): Promise<void> { let entries; try { entries = await readdir(path, { withFileTypes: true }); } catch { return; } for (const entry of entries) if (entry.isDirectory() && shouldRemove(entry.name)) await rm(join(path, entry.name), { recursive: true, force: true }); }
