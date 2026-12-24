import { documentFromParts, notReadable, readFileParts, type ParsedMaterialDocument, type SelectedFileParts } from "./parse-selected-file.js";
import { looksLikeJobPosting, looksLikeResume } from "./resume-recognition.js";
import type { SelectedFileContent } from "./types.js";

/** Recognizes pages that are only pictures, on this computer. A page without text gets "". */
export interface ScannedPageReader {
  readPages(pdf: Uint8Array, pages: readonly number[], signal?: AbortSignal): Promise<string[]>;
}

export type SelectedDocumentKind = "resume" | "material";

export interface SelectedDocument extends ParsedMaterialDocument {
  kind: SelectedDocumentKind;
  /** Pages whose text was recognized: it may have mistakes. */
  recognizedPages: number[];
  /** Pages that are pictures and gave no text. */
  unreadPages: number[];
}

/** Whole text of an attachment. Text is read once; pages that are pictures only when someone asks for the text. */
export class SelectedDocumentReading {
  #parts: Promise<SelectedFileParts> | undefined;
  #document: Promise<SelectedDocument> | undefined;

  public constructor(
    private readonly file: SelectedFileContent,
    private readonly scans?: ScannedPageReader,
  ) {}

  /** `signal` stops the recognition of scanned pages, for every caller that waits for this text. */
  public document(signal?: AbortSignal): Promise<SelectedDocument> {
    return this.#document ??= this.#read(signal).catch((error: unknown) => {
      this.#document = undefined;
      throw error;
    });
  }

  /** Cheap: "scan" when only recognizing the pages would tell. */
  public async kind(): Promise<SelectedDocumentKind | "scan"> {
    const read = await this.#readParts();
    return read.ocrPages.length ? "scan" : kindOf(documentFromParts(this.file, read).text);
  }

  /** For a file handed over without a word: is it somebody's job posting? Pages that are pictures are not read for this. */
  public async isJobPosting(): Promise<boolean> {
    return looksLikeJobPosting(documentFromParts(this.file, await this.#readParts()).text);
  }

  #readParts(): Promise<SelectedFileParts> {
    return this.#parts ??= readFileParts(this.file).catch((error: unknown) => {
      this.#parts = undefined;
      throw error;
    });
  }

  async #read(signal?: AbortSignal): Promise<SelectedDocument> {
    const { parts, ocrPages } = await this.#readParts();
    if (!ocrPages.length) return withKind(documentFromParts(this.file, { parts, ocrPages }), [], []);
    const { filename } = this.file.metadata;
    const readable = parts.some((part) => part.text.trim());
    if (!this.scans) throw notReadable(filename, ocrPages, readable ? "text" : "");
    let texts: string[] = [];
    try {
      texts = await this.scans.readPages(this.file.content, ocrPages, signal);
    } catch (error: unknown) {
      signal?.throwIfAborted();
      const reason = (error instanceof Error ? error.message : "").replace(/[。.]$/u, "");
      if (!readable) throw new Error(`“${filename}”是图片或扫描件，本机识别没有成功：${reason}。请换一份更清楚或能选中文字的文件，或把文字直接粘贴到对话`);
    }
    const recognized = new Map(ocrPages.map((page, index) => [page, texts[index]?.trim() ?? ""] as const));
    const document = documentFromParts(this.file, {
      parts: parts.map((part, index) => ({ ...part, text: recognized.get(index + 1) || part.text })), ocrPages,
    });
    if (!document.text) throw new Error(`“${filename}”是图片或扫描件，本机没有识别出文字。请换一份更清楚或能选中文字的文件，或把文字直接粘贴到对话`);
    return withKind({ ...document, requiresOcr: false },
      ocrPages.filter((page) => recognized.get(page)), ocrPages.filter((page) => !recognized.get(page)));
  }
}

function withKind(document: ParsedMaterialDocument, recognizedPages: number[], unreadPages: number[]): SelectedDocument {
  return { ...document, kind: kindOf(document.text), recognizedPages, unreadPages };
}

const kindOf = (text: string): SelectedDocumentKind => looksLikeResume(text) ? "resume" : "material";

/** Told to the model and to the user wherever recognized text is used. */
export function recognizedNote({ recognizedPages, unreadPages }: Pick<SelectedDocument, "recognizedPages" | "unreadPages">): string | undefined {
  const notes = [
    recognizedPages.length ? `第 ${recognizedPages.join("、")} 页的文字由本机识别，可能有错字，请核对姓名、电话、日期和数字` : "",
    unreadPages.length ? `第 ${unreadPages.join("、")} 页是图片，没有识别出文字` : "",
  ].filter(Boolean);
  return notes.length ? `${notes.join("。")}。` : undefined;
}
