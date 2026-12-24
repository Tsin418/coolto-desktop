import type { ScannedPageReader, SelectedDocumentKind } from "../../files/selected-document.js";
import type { SelectedFileMetadata } from "../../files/types.js";
import { captureHostFileReference } from "./attachments/host-file-reference.js";
import { SelectedFileRegistry } from "../../files/selected-file-registry.js";

/** A large PDF may take longer; the message is sent without knowing then. */
const KIND_WAIT_MS = 2_000;

export class ConversationSelectedFiles {
  readonly #registries = new Map<string, SelectedFileRegistry>();
  /** Where each chosen file came from, by its id; it never leaves this process or reaches the disk. */
  readonly #sources = new Map<string, Map<string, string>>();

  public constructor(private readonly scans?: ScannedPageReader) {}

  /** Asked for when a message is sent: what each attached file is, as far as its text tells it at once. */
  public async kinds(conversationId: string): Promise<ReadonlyMap<string, SelectedDocumentKind | "scan">> {
    const registry = this.#registries.get(conversationId);
    const kinds = new Map<string, SelectedDocumentKind | "scan">();
    registry?.markSent();
    await Promise.all((registry?.list() ?? []).map(async ({ id }) => {
      let timer: NodeJS.Timeout | undefined;
      const kind = await Promise.race([
        registry!.reading(id).then((reading) => reading.kind()).catch(() => undefined),
        new Promise<undefined>((resolve) => { timer = setTimeout(() => resolve(undefined), KIND_WAIT_MS); }),
      ]);
      clearTimeout(timer);
      if (kind) kinds.set(id, kind);
    }));
    return kinds;
  }

  public forConversation(conversationId: string): SelectedFileRegistry {
    const existing = this.#registries.get(conversationId);
    if (existing) return existing;
    const created = new SelectedFileRegistry(this.scans);
    this.#registries.set(conversationId, created);
    return created;
  }

  public list(conversationId: string): SelectedFileMetadata[] {
    return this.#registries.get(conversationId)?.list() ?? [];
  }

  public async replace(
    conversationId: string,
    inputPath: string,
  ): Promise<SelectedFileMetadata> {
    const file = await captureHostFileReference(
      this.forConversation(conversationId),
      inputPath,
    );
    const sources = this.#sources.get(conversationId) ?? new Map<string, string>();
    this.#sources.set(conversationId, sources.set(file.id, inputPath));
    return file;
  }

  /** Reads a file again that the user chose in this conversation since the app started. */
  public async restore(conversationId: string, fileId: string): Promise<SelectedFileMetadata | undefined> {
    const source = this.#sources.get(conversationId)?.get(fileId);
    return source === undefined ? undefined : this.replace(conversationId, source);
  }

  public remove(conversationId: string, fileId: string): void {
    const registry = this.#registries.get(conversationId);
    if (!registry) {
      throw new Error(`未找到用户明确选择的附件：${fileId}`);
    }
    registry.remove(fileId);
  }

  public release(conversationId: string): void {
    this.#registries.get(conversationId)?.clear();
    this.#registries.delete(conversationId);
    this.#sources.delete(conversationId);
  }

  public clear(): void {
    for (const registry of this.#registries.values()) registry.clear();
    this.#registries.clear();
    this.#sources.clear();
  }
}
