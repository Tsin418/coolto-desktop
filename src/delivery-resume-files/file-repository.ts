import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, readdir, rm, unlink, writeFile } from "node:fs/promises";
import { basename, join, resolve } from "node:path";

import {
  validateDeliveryResumeContent, validateDeliveryResumeFile, type ValidatedDeliveryResumeFile,
} from "./file-validation.js";
import { MAX_DELIVERY_RESUME_FILES, MAX_DELIVERY_RESUME_NOTE_CHARS } from "./limits.js";
import { serializeManifestChange } from "./manifest-queue.js";
import { replaceDeliveryResumeFile } from "./atomic-file.js";
import { removeDeliveryResumeBlob } from "./blob-remove.js";
import { writeUploadStagingCopy } from "./upload-staging-path.js";
import {
  emptyDeliveryResumeManifest, DELIVERY_RESUME_SLOTS, normalizeDeliveryResumeManifest,
  type DeliveryResumeManifest,
} from "./manifest.js";
import type { DeliveryResumeFile, DeliveryResumeFileCodec, DeliveryResumeFileSource } from "./types.js";

export class DeliveryResumeFileRepository implements DeliveryResumeFileSource {
  readonly #manifestPath: string;
  readonly #stagingDirectory: string;
  #initialized = false;

  public constructor(
    private readonly ownerId: string,
    private readonly directory: string,
    private readonly codec: DeliveryResumeFileCodec,
  ) {
    this.#manifestPath = join(directory, "manifest.coolto");
    this.#stagingDirectory = join(directory, "staging");
  }

  public async list(): Promise<DeliveryResumeFile[]> {
    const manifest = await this.#readManifest();
    return structuredClone(manifest.files.sort(compareFiles));
  }

  public async get(fileId: string): Promise<DeliveryResumeFile> {
    assertFileId(fileId);
    const file = (await this.#readManifest()).files.find((item) => item.id === fileId);
    if (!file) throw new Error("用户原始简历不存在");
    return structuredClone(file);
  }

  /** The checked bytes of a stored file, for the user's own data export. */
  public async content(fileId: string): Promise<Uint8Array> {
    return this.#readBlob(await this.get(fileId));
  }

  public async importFile(path: string): Promise<DeliveryResumeFile> {
    return this.#importValidated(await validateDeliveryResumeFile(path));
  }

  public async importContent(
    filename: string,
    content: Uint8Array,
  ): Promise<DeliveryResumeFile> {
    return this.#importValidated(
      validateDeliveryResumeContent(filename, content),
    );
  }

  #importValidated(validated: ValidatedDeliveryResumeFile): Promise<DeliveryResumeFile> {
    return this.#serialized(async () => {
      const manifest = await this.#readManifest();
      const duplicate = manifest.files.find((file) => file.sha256 === validated.metadata.sha256);
      if (duplicate) return structuredClone(duplicate);
      const slot = DELIVERY_RESUME_SLOTS.find((candidate) =>
        !manifest.files.some((file) => file.slot === candidate));
      if (!slot) throw new Error(`最多保存 ${MAX_DELIVERY_RESUME_FILES} 份原始简历，请先删除一份后重试`);
      const metadata = { ...validated.metadata, preferred: manifest.files.length === 0, slot };
      await this.#writeBlob(metadata.id, validated.content);
      try {
        manifest.files.push(metadata);
        await this.#writeManifest(manifest);
      } catch (error) {
        await removeDeliveryResumeBlob(this.#blobPath(metadata.id)).catch(() => undefined);
        throw error;
      }
      return structuredClone(metadata);
    });
  }

  /** Without a note the one the file has stays; an empty one removes it. */
  public async rename(fileId: string, title: string, note?: string): Promise<DeliveryResumeFile> {
    if (typeof title !== "string" || (note !== undefined && typeof note !== "string")) {
      throw new Error("投递文件名称不能为空");
    }
    const nextTitle = title.trim();
    const nextNote = note?.replace(/\s+/gu, " ").trim();
    if (nextNote && nextNote.length > MAX_DELIVERY_RESUME_NOTE_CHARS) {
      throw new Error(`备注不能超过 ${MAX_DELIVERY_RESUME_NOTE_CHARS} 个字符`);
    }
    if (!nextTitle) throw new Error("投递文件名称不能为空");
    if (nextTitle.length > 240) throw new Error("投递文件名称不能超过 240 个字符");
    return this.#update(fileId, ({ note: current, ...file }) => {
      const kept = nextNote ?? current;
      return { ...file, title: nextTitle, ...(kept ? { note: kept } : {}), updatedAt: new Date().toISOString() };
    });
  }

  public async setPreferred(fileId: string): Promise<DeliveryResumeFile> {
    assertFileId(fileId);
    return this.#serialized(async () => {
      const manifest = await this.#readManifest();
      const selected = manifest.files.find((file) => file.id === fileId);
      if (!selected) throw new Error("用户原始简历不存在");
      const now = new Date().toISOString();
      manifest.files = manifest.files.map((file) => ({
        ...file,
        preferred: file.id === fileId,
        ...(file.id === fileId ? { updatedAt: now } : {}),
      }));
      await this.#writeManifest(manifest);
      return structuredClone(manifest.files.find((file) => file.id === fileId)!);
    });
  }

  public async delete(fileId: string): Promise<void> {
    assertFileId(fileId);
    await this.#serialized(async () => {
      const manifest = await this.#readManifest();
      const removed = manifest.files.find((file) => file.id === fileId);
      if (!removed) throw new Error("用户原始简历不存在");
      // Blob first: if a lock outlasts the retries the entry stays listed and the user can retry.
      await removeDeliveryResumeBlob(this.#blobPath(fileId));
      manifest.files = manifest.files.filter((file) => file.id !== fileId);
      if (removed.preferred && manifest.files[0]) manifest.files[0].preferred = true;
      await this.#writeManifest(manifest);
    });
  }

  public async stage(fileId: string): Promise<string> {
    const file = await this.get(fileId);
    const content = await this.#readBlob(file);
    return writeUploadStagingCopy(this.#stagingDirectory, basename(file.originalFilename), content);
  }

  public async clearStaging(): Promise<void> {
    await rm(this.#stagingDirectory, { recursive: true, force: true, maxRetries: 5 });
  }

  public async clearAll(): Promise<void> {
    // 排在进行中的导入之后删除，避免其随后写回的清单让已清空的数据复活。
    await this.#serialized(() => rm(this.directory, { recursive: true, force: true, maxRetries: 5 }));
  }

  #update(
    fileId: string,
    update: (file: DeliveryResumeFile) => DeliveryResumeFile,
  ): Promise<DeliveryResumeFile> {
    assertFileId(fileId);
    return this.#serialized(async () => {
      const manifest = await this.#readManifest();
      const index = manifest.files.findIndex((file) => file.id === fileId);
      if (index < 0) throw new Error("用户原始简历不存在");
      manifest.files[index] = update(manifest.files[index]!);
      await this.#writeManifest(manifest);
      return structuredClone(manifest.files[index]!);
    });
  }

  #serialized<T>(task: () => Promise<T>): Promise<T> {
    return serializeManifestChange(resolve(this.directory), task);
  }

  async #readManifest(): Promise<DeliveryResumeManifest> {
    await this.#initialize();
    try {
      const decoded = this.codec.decodeText(await readFile(this.#manifestPath));
      const parsed = JSON.parse(decoded) as unknown;
      const manifest = normalizeDeliveryResumeManifest(parsed);
      if (!manifest || manifest.ownerId !== this.ownerId) {
        throw new Error("本地投递文件清单无效或不属于当前用户");
      }
      return manifest;
    } catch (error: unknown) {
      if (!isMissing(error)) throw error;
      return emptyDeliveryResumeManifest(this.ownerId);
    }
  }

  async #writeManifest(manifest: DeliveryResumeManifest): Promise<void> {
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
    const temporary = `${this.#manifestPath}.${randomUUID()}.tmp`;
    await writeFile(
      temporary,
      this.codec.encodeText(JSON.stringify(manifest)),
      { mode: 0o600, flush: true },
    );
    await replaceDeliveryResumeFile(temporary, this.#manifestPath);
  }

  async #writeBlob(fileId: string, content: Uint8Array): Promise<void> {
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
    const destination = this.#blobPath(fileId);
    const temporary = `${destination}.${randomUUID()}.tmp`;
    await writeFile(temporary, this.codec.encodeBytes(content), { mode: 0o600, flush: true });
    await replaceDeliveryResumeFile(temporary, destination);
  }

  async #readBlob(file: DeliveryResumeFile): Promise<Uint8Array> {
    let content: Uint8Array;
    try {
      content = this.codec.decodeBytes(await readFile(this.#blobPath(file.id)));
    } catch (error: unknown) {
      if (!isMissing(error)) throw error;
      throw new Error(`用户原始简历“${file.title}”的本地文件已缺失`);
    }
    const hash = createHash("sha256").update(content).digest("hex");
    if (content.byteLength !== file.sizeBytes || hash !== file.sha256) {
      throw new Error(`用户原始简历“${file.title}”完整性校验失败`);
    }
    return content;
  }

  #blobPath(fileId: string): string {
    return join(this.directory, `${fileId}.blob.coolto`);
  }

  async #initialize(): Promise<void> {
    if (this.#initialized) return;
    this.#initialized = true;
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
    await rm(this.#stagingDirectory, { recursive: true, force: true, maxRetries: 5 });
    const names = await readdir(this.directory);
    await Promise.all(names.filter((name) => name.endsWith(".tmp"))
      .map((name) => unlink(join(this.directory, name)).catch(() => undefined)));
  }
}

function assertFileId(value: string): void {
  if (!/^[0-9a-f-]{36}$/iu.test(value)) throw new Error("无效的投递文件 ID");
}

function compareFiles(left: DeliveryResumeFile, right: DeliveryResumeFile): number {
  return Number(right.preferred) - Number(left.preferred) ||
    right.updatedAt.localeCompare(left.updatedAt) || left.id.localeCompare(right.id);
}

function isMissing(error: unknown): boolean {
  return error instanceof Error && "code" in error &&
    (error as NodeJS.ErrnoException).code === "ENOENT";
}
