import { createHash } from "node:crypto";

import { MAX_DELIVERY_RESUME_FILES } from "../delivery-resume-files/limits.js";
import type { DeliveryResumeFileStore } from "../delivery-resume-files/types.js";
import type { SelectedFileRegistry } from "../files/selected-file-registry.js";

/** What happens to the file itself when the card is accepted. */
export type ImportOriginalState = "new" | "stored" | "full";

export interface ImportSource {
  filename: string;
  /** The text was recognized from pictures and may have mistakes. */
  recognized: boolean;
  /** Some pages gave no text at all. */
  incomplete: boolean;
  /** Only for a resume: its bytes never leave the main process. */
  original?: { content: Uint8Array; state: ImportOriginalState };
}

interface KnownFile extends Omit<ImportSource, "original"> {
  fileId: string;
  content?: Uint8Array;
}

/** The attachment an import was made from. */
export class ImportSources {
  /** The attachment leaves the chat once it is sent; a card the user asks to change still needs it. */
  #last: KnownFile | undefined;

  public constructor(
    private readonly files?: SelectedFileRegistry,
    private readonly originals?: Pick<DeliveryResumeFileStore, "list">,
  ) {}

  public async read(fileId?: string): Promise<ImportSource | undefined> {
    const file = await this.#find(fileId);
    if (!file) return undefined;
    const { content, fileId: _fileId, ...source } = file;
    if (!content || !this.originals) return source;
    const stored = await this.originals.list();
    const sha256 = createHash("sha256").update(content).digest("hex");
    const state = stored.some((item) => item.sha256 === sha256) ? "stored"
      : stored.length >= MAX_DELIVERY_RESUME_FILES ? "full" : "new";
    return { ...source, original: { content, state } };
  }

  async #find(fileId: string | undefined): Promise<KnownFile | undefined> {
    const attached = this.files?.list() ?? [];
    const chosen = attached.find((file) => file.id === fileId)
      ?? (attached.length === 1 && !fileId ? attached[0] : undefined);
    if (!chosen || !this.files) return !fileId || this.#last?.fileId === fileId ? this.#last : undefined;
    const document = await (await this.files.reading(chosen.id)).document();
    const keeps = document.kind === "resume" && (chosen.type === "pdf" || chosen.type === "docx");
    return this.#last = {
      fileId: chosen.id, filename: chosen.filename,
      recognized: document.recognizedPages.length > 0, incomplete: document.unreadPages.length > 0,
      ...(keeps ? { content: (await this.files.read(chosen.id)).content } : {}),
    };
  }
}
