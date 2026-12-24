import { createHash } from "node:crypto";

import { MAX_DELIVERY_RESUME_FILES } from "../delivery-resume-files/limits.js";
import type { DeliveryResumeFileStore } from "../delivery-resume-files/types.js";
import type { SelectedFileRegistry } from "../files/selected-file-registry.js";
import { holdsContact } from "./source-check.js";

/** What happens to the file itself when the card is accepted. */
export type ImportOriginalState = "new" | "stored" | "full";

export interface ImportSource {
  filename: string;
  text: string;
  /** The text was recognized from pictures and may have mistakes. */
  recognized: boolean;
  /** Some pages gave no text at all. */
  incomplete: boolean;
  /** Only for a resume: its bytes never leave the main process. */
  original?: { content: Uint8Array; state: ImportOriginalState };
}

interface KnownFile extends Omit<ImportSource, "original"> {
  fileId: string;
  isResume: boolean;
  /** Only a PDF or a Word file can be sent to a site later. */
  content?: Uint8Array;
}

/** The attachment an import was made from. */
export class ImportSources {
  /** Only one sent attachment stays readable; a card the user asks to change may be about an earlier one. */
  #last: KnownFile | undefined;

  public constructor(
    private readonly files?: SelectedFileRegistry,
    private readonly originals?: Pick<DeliveryResumeFileStore, "list">,
  ) {}

  /** `contacts` are the user's, as the assistant read them: they show a resume with unusual headings. */
  public async read(fileId?: string, contacts: readonly (string | undefined)[] = []): Promise<ImportSource | undefined> {
    const file = await this.#find(fileId);
    if (!file) return undefined;
    const { content, fileId: _fileId, isResume, ...source } = file;
    if (!content || !this.originals || !(isResume || holdsContact(file.text, contacts))) return source;
    const stored = await this.originals.list();
    const sha256 = createHash("sha256").update(content).digest("hex");
    const state = stored.some((item) => item.sha256 === sha256) ? "stored"
      : stored.length >= MAX_DELIVERY_RESUME_FILES ? "full" : "new";
    return { ...source, original: { content, state } };
  }

  async #find(fileId: string | undefined): Promise<KnownFile | undefined> {
    const attached = this.files?.list() ?? [];
    const id = fileId ?? (attached.length === 1 ? attached[0]!.id : undefined);
    if (!id || !this.files?.has(id)) return !fileId || this.#last?.fileId === fileId ? this.#last : undefined;
    const document = await (await this.files.reading(id)).document();
    const { metadata, content } = await this.files.read(id);
    return this.#last = {
      fileId: id, filename: metadata.filename, text: document.text, isResume: document.kind === "resume",
      recognized: document.recognizedPages.length > 0, incomplete: document.unreadPages.length > 0,
      ...(metadata.type === "pdf" || metadata.type === "docx" ? { content } : {}),
    };
  }
}
