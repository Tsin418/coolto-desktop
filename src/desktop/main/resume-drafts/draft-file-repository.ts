import { AsyncLocalStorage } from "node:async_hooks";
import { mkdir, readFile, readdir, rm } from "node:fs/promises";
import { join } from "node:path";

import type {
  LocalResumeDraft,
  ResumeDraftCodec,
} from "../../../resume/draft/types.js";
import { assertNoAmbiguousLegacyDirectory } from "../../../privacy/local-scope.js";
import { idsWithContent, isLostFile } from "../lost-file.js";
import {
  codecAvailable,
  decodeDraftRecord,
  DraftScopeMismatchError,
  encodeDraftRecord,
  reportUnreadableDraft,
} from "./draft-file-record.js";
import {
  isMissingFileError,
  unlinkDraftFile,
  writeDraftFileAtomically,
} from "./draft-file-io.js";
import { assertDraftWritable, type DraftSaveOptions } from "./draft-write-guard.js";

interface ArtifactOperationContext {
  repositoryKey: string;
  directoryKey: string;
  artifactId: string | undefined;
  active: boolean;
}
const operationContext = new AsyncLocalStorage<ArtifactOperationContext>();
const pendingWrites = new Map<string, Promise<void>>();
/** Drafts deleted in this process: a write still holding an old copy must not recreate them. */
const deletedDrafts = new Set<string>();
export class ResumeDraftFileRepository {
  public constructor(
    private readonly ownerId: string,
    private readonly directory: string,
    private readonly codec: ResumeDraftCodec,
    private readonly scopeDigest?: string,
    private readonly legacyDirectory?: string,
  ) {}

  public async list(): Promise<LocalResumeDraft[]> {
    await this.ensureDirectory();
    const filenames = await readdir(this.directory);
    const records = await Promise.all(
      filenames
        .filter((filename) => filename.endsWith(".coolto-resume"))
        .map((filename) => this.readListed(join(this.directory, filename))),
    );
    return records
      .filter((draft): draft is LocalResumeDraft => draft !== undefined)
      .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
  }

  /** Every id with a file, except the ones whose content is lost: a backup may fill those. */
  public async keptIds(): Promise<Set<string>> {
    await this.ensureDirectory();
    const ids = (await readdir(this.directory))
      .filter((filename) => filename.endsWith(".coolto-resume"))
      .map((filename) => filename.slice(0, -".coolto-resume".length));
    return idsWithContent(ids, (id) => this.isLost(this.pathFor(id)));
  }

  public async get(artifactId: string): Promise<LocalResumeDraft> {
    assertArtifactId(artifactId);
    const draft = await this.read(this.pathFor(artifactId));
    if (!draft) throw new Error("本地简历草稿不存在");
    return draft;
  }

  /** Waits for in-flight operations on the draft, so none of them can write it back. */
  public async delete(artifactId: string): Promise<void> {
    assertArtifactId(artifactId);
    const key = this.writeKey(artifactId);
    await this.withArtifactOperationLock(artifactId, () =>
      withWriteLock(key, async () => {
        await unlinkDraftFile(this.pathFor(artifactId));
        deletedDrafts.add(key);
      }),
    );
  }

  public async clearAll(): Promise<void> {
    await rm(this.directory, { recursive: true, force: true, maxRetries: 5 });
  }

  public async save(
    draft: LocalResumeDraft,
    options: DraftSaveOptions = {},
  ): Promise<void> {
    assertArtifactId(draft.artifactId);
    if (draft.ownerId !== this.ownerId) {
      throw new Error("拒绝保存其他用户的本地简历草稿");
    }
    const destination = this.pathFor(draft.artifactId);
    await this.ensureDirectory();
    const key = this.writeKey(draft.artifactId);
    await withWriteLock(key, async () => {
      if (options.restore) deletedDrafts.delete(key);
      if (deletedDrafts.has(key)) throw new Error("本地简历草稿已删除");
      const current = options.restore && await this.isLost(destination)
        ? undefined : await this.read(destination);
      assertDraftWritable(current, draft, options);
      const encoded = encodeDraftRecord(draft, this.codec, this.scope());
      await writeDraftFileAtomically(destination, encoded);
    });
  }
  public async withArtifactOperationLock<T>(
    artifactId: string | undefined,
    task: () => Promise<T>,
  ): Promise<T> {
    if (artifactId) assertArtifactId(artifactId);
    const directoryKey = `${this.directory}\0operation`;
    const repositoryKey = `${this.ownerId}\0${this.directory}`;
    const current = operationContext.getStore();
    if (
      current?.active &&
      current.repositoryKey === repositoryKey &&
      current.directoryKey === directoryKey &&
      (current.artifactId === artifactId ||
        current.artifactId === undefined ||
        artifactId === undefined)
    ) {
      return task();
    }
    await this.ensureDirectory();
    const marker: ArtifactOperationContext = {
      repositoryKey,
      directoryKey,
      artifactId,
      active: true,
    };
    return withWriteLock(
      directoryKey,
      () => withWriteLock(
        `${this.directory}\0${artifactId ?? "*"}\0operation`,
        () => operationContext.run(marker, async () => {
          try {
            return await task();
          } finally {
            marker.active = false;
          }
        }),
      ),
    );
  }

  private async ensureDirectory(): Promise<void> {
    if (this.legacyDirectory) {
      await assertNoAmbiguousLegacyDirectory(this.legacyDirectory, this.directory);
    }
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
  }

  private pathFor(artifactId: string): string {
    return join(this.directory, `${artifactId}.coolto-resume`);
  }

  private writeKey(artifactId: string): string {
    return `${this.directory}\0${artifactId}`;
  }

  private scope() {
    return { ownerId: this.ownerId, scopeDigest: this.scopeDigest };
  }

  private async isLost(path: string): Promise<boolean> {
    return codecAvailable(this.codec) && isLostFile(path, (bytes) => this.codec.decode(bytes));
  }

  private async read(path: string): Promise<LocalResumeDraft | undefined> {
    let bytes: Uint8Array;
    try {
      bytes = await readFile(path);
    } catch (error: unknown) {
      if (isMissingFileError(error)) return undefined;
      throw error;
    }
    return decodeDraftRecord(bytes, this.codec, this.scope());
  }

  /**
   * One zero-length, truncated, undecryptable or newer-format file must not hide every
   * other draft: it is skipped (and left on disk) with a metadata-only diagnostic. A file
   * from another API scope, or a key store that is down, still fails the whole list.
   */
  private async readListed(path: string): Promise<LocalResumeDraft | undefined> {
    try {
      return await this.read(path);
    } catch (error: unknown) {
      if (error instanceof DraftScopeMismatchError || !codecAvailable(this.codec)) throw error;
      reportUnreadableDraft(path, error);
      return undefined;
    }
  }
}

async function withWriteLock<T>(
  key: string,
  task: () => Promise<T>,
): Promise<T> {
  const previous = pendingWrites.get(key) ?? Promise.resolve();
  const next = previous.then(task, task);
  const marker = next.then(() => undefined, () => undefined);
  pendingWrites.set(key, marker);
  return next.finally(() => {
    if (pendingWrites.get(key) === marker) pendingWrites.delete(key);
  });
}
function assertArtifactId(value: string): void {
  if (!/^[0-9a-f-]{36}$/iu.test(value)) {
    throw new Error("无效的本地简历 ID");
  }
}
