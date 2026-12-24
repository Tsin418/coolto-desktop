import { randomUUID } from "node:crypto";
import type { Stats } from "node:fs";
import { lstat, open, realpath, type FileHandle } from "node:fs/promises";
import { basename, extname } from "node:path";

import { SelectedDocumentReading, type ScannedPageReader } from "./selected-document.js";
import type {
  MaterialSelectedFileContent,
  MaterialSelectedFileMetadata,
  SelectedFileContent,
  SelectedFileMetadata,
  SupportedImportFileType,
  SupportedMaterialFileType,
} from "./types.js";

const MAX_FILE_SIZE_MB = 20;
const MAX_FILE_SIZE = MAX_FILE_SIZE_MB * 1024 * 1024;
const READ_CHUNK_SIZE = 1024 * 1024;
export const FILE_TYPES: Record<string, SupportedImportFileType> = {
  ".pdf": "pdf",
  ".docx": "docx",
  ".txt": "text",
  ".md": "markdown",
  ".markdown": "markdown",
};
const MATERIAL_FILE_TYPES: Record<string, SupportedMaterialFileType> = {
  ...FILE_TYPES,
  ".png": "png",
  ".jpg": "jpg",
  ".jpeg": "jpeg",
};

type AnyMetadata = SelectedFileMetadata | MaterialSelectedFileMetadata;

interface RegisteredFile {
  metadata: MaterialSelectedFileMetadata;
  content: Uint8Array;
  reading?: SelectedDocumentReading;
  sent?: boolean;
}

interface FileIdentity {
  device: number;
  inode: number;
  sizeBytes: number;
  modifiedAtMs: number;
  createdAtMs: number;
}

export class SelectedFileRegistry {
  readonly #files = new Map<string, RegisteredFile>();
  #lastSent: RegisteredFile | undefined;

  public constructor(private readonly scans?: ScannedPageReader) {}

  public async registerPaths(paths: string[]): Promise<SelectedFileMetadata[]> {
    const prepared = await Promise.all(paths.map((path) => this.#inspect(path, false)));
    this.#commit(prepared);
    return prepared.flatMap(({ metadata }) => {
      const selected = toSelectedMetadata(metadata);
      return selected ? [selected] : [];
    });
  }

  public async replacePaths(paths: string[]): Promise<SelectedFileMetadata[]> {
    const prepared = await Promise.all(paths.map((path) => this.#inspect(path, false)));
    this.#files.clear();
    this.#commit(prepared);
    return prepared.flatMap(({ metadata }) => {
      const selected = toSelectedMetadata(metadata);
      return selected ? [selected] : [];
    });
  }

  public async registerMaterialPaths(paths: string[]): Promise<MaterialSelectedFileMetadata[]> {
    const prepared = await Promise.all(paths.map((path) => this.#inspect(path, true)));
    this.#commit(prepared);
    return prepared.map(({ metadata }) => ({ ...metadata }));
  }

  public list(): SelectedFileMetadata[] {
    return [...this.#files.values()]
      .map(({ metadata }) => toSelectedMetadata(metadata))
      .filter((metadata): metadata is SelectedFileMetadata => metadata !== undefined);
  }

  public listMaterial(): MaterialSelectedFileMetadata[] {
    return [...this.#files.values()].map(({ metadata }) => ({ ...metadata }));
  }

  public async read(fileId: string): Promise<SelectedFileContent> {
    const file = this.#required(fileId);
    const metadata = toSelectedMetadata(file.metadata);
    if (!metadata) throw new Error("图片材料不能进入对话附件通道");
    return { metadata, content: Buffer.from(file.content) };
  }

  /** The text of a file, read once however often it is asked for. */
  public async reading(fileId: string): Promise<SelectedDocumentReading> {
    const selected = await this.read(fileId);
    return this.#required(fileId).reading ??= new SelectedDocumentReading(selected, this.scans);
  }

  public async readMaterial(fileId: string): Promise<MaterialSelectedFileContent> {
    const file = this.#required(fileId);
    return { metadata: { ...file.metadata }, content: Buffer.from(file.content) };
  }

  /** The listed files go out with a message. */
  public markSent(): void {
    for (const file of this.#files.values()) file.sent = true;
  }

  /**
   * Takes a file off the list. One that was sent can still be read by its id until the next one:
   * the user often answers "导入吧" only in the next message. One taken out before is gone.
   */
  public remove(fileId: string): void {
    const file = this.#files.get(fileId);
    if (!file) throw new Error(`未找到用户明确选择的附件：${fileId}`);
    this.#files.delete(fileId);
    if (file.sent) this.#lastSent = file;
  }

  public has(fileId: string): boolean {
    return this.#files.has(fileId) || this.#lastSent?.metadata.id === fileId;
  }

  public clear(): void {
    this.#files.clear();
    this.#lastSent = undefined;
  }

  // Errors from here are shown to the user as-is: name the file, never its path.
  async #inspect(inputPath: string, allowImages: boolean): Promise<RegisteredFile> {
    const inputStat = await lstat(inputPath).catch(() => undefined);
    if (!inputStat || inputStat.isSymbolicLink()) {
      throw new Error("为了保护本地文件边界，不能选择符号链接或已失效的附件");
    }
    if (!inputStat.isFile()) throw notRegularFileError(basename(inputPath));
    const resolvedPath = await realpath(inputPath).catch(() => {
      throw invalidatedFileError(basename(inputPath));
    });
    const filename = basename(resolvedPath);
    const type = MATERIAL_FILE_TYPES[extname(resolvedPath).toLowerCase()];
    if (!type || (!allowImages && !isConversationType(type))) {
      // The chat reads pictures too, only not through here: a picture that gets here was not read.
      throw new Error(`不支持的附件类型：${filename}；仅支持 PDF、DOCX、TXT、MD${allowImages || !type ? "、PNG、JPG" : ""}`);
    }
    const handle = await open(resolvedPath, "r").catch(() => {
      throw invalidatedFileError(filename);
    });
    try {
      const before = await statOpen(handle, filename);
      if (!before.isFile()) throw notRegularFileError(filename);
      if (before.size > MAX_FILE_SIZE) throw tooLargeError(filename);
      const content = await readCapped(handle, Number(before.size), filename);
      const after = await statOpen(handle, filename);
      if (!sameIdentity(identityFromStat(before), identityFromStat(after)) || content.byteLength !== Number(after.size)) {
        throw invalidatedFileError(filename);
      }
      return {
        metadata: { id: `attachment-${randomUUID()}`, filename, type, sizeBytes: content.byteLength },
        content: new Uint8Array(content),
      };
    } finally {
      await handle.close().catch(() => undefined);
    }
  }

  #required(fileId: string): RegisteredFile {
    const file = this.#files.get(fileId) ?? (this.#lastSent?.metadata.id === fileId ? this.#lastSent : undefined);
    if (!file) throw new Error(`未找到用户明确选择的附件：${fileId}`);
    return file;
  }

  #commit(files: RegisteredFile[]): void {
    for (const file of files) this.#files.set(file.metadata.id, file);
  }
}

function isConversationType(type: SupportedMaterialFileType): type is SupportedImportFileType {
  return type === "pdf" || type === "docx" || type === "text" || type === "markdown";
}

function toSelectedMetadata(metadata: AnyMetadata): SelectedFileMetadata | undefined {
  return isConversationType(metadata.type) ? { ...metadata, type: metadata.type } : undefined;
}

function identityFromStat(value: Stats): FileIdentity {
  return {
    device: Number(value.dev),
    inode: Number(value.ino),
    sizeBytes: Number(value.size),
    modifiedAtMs: Number(value.mtimeMs),
    createdAtMs: Number(value.birthtimeMs),
  };
}

function sameIdentity(left: FileIdentity, right: FileIdentity): boolean {
  return (
    left.device === right.device &&
    left.inode === right.inode &&
    left.sizeBytes === right.sizeBytes &&
    left.modifiedAtMs === right.modifiedAtMs &&
    left.createdAtMs === right.createdAtMs
  );
}

function statOpen(handle: FileHandle, filename: string): Promise<Stats> {
  return handle.stat().catch(() => {
    throw invalidatedFileError(filename);
  });
}

/** Reads at most MAX_FILE_SIZE + 1 bytes, so a file that grows after the size check cannot exceed the limit in memory. */
async function readCapped(handle: FileHandle, expectedSize: number, filename: string): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let total = 0;
  let wanted = Math.min(expectedSize, MAX_FILE_SIZE) + 1;
  for (;;) {
    const chunk = Buffer.alloc(wanted);
    const { bytesRead } = await handle.read(chunk, 0, wanted, total).catch(() => {
      throw invalidatedFileError(filename);
    });
    if (bytesRead === 0) return chunks.length === 1 ? chunks[0]! : Buffer.concat(chunks, total);
    chunks.push(chunk.subarray(0, bytesRead));
    total += bytesRead;
    if (total > MAX_FILE_SIZE) throw tooLargeError(filename);
    wanted = Math.min(READ_CHUNK_SIZE, MAX_FILE_SIZE + 1 - total);
  }
}

function notRegularFileError(filename: string): Error {
  return new Error(`附件不是普通文件：${filename}`);
}

function tooLargeError(filename: string): Error {
  return new Error(`附件超过 ${MAX_FILE_SIZE_MB}MB：${filename}`);
}

function invalidatedFileError(filename: string): Error {
  return new Error(`附件“${filename}”已失效或被替换，请重新选择`);
}
