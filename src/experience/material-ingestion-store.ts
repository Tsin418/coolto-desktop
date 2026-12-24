import { randomUUID } from "node:crypto";

import type { SelectedFileRegistry } from "../files/selected-file-registry.js";
import type { BrowserPageReader } from "../browser/types.js";
import {
  materialCriticalTexts,
  materialNumbers,
  minimumDetailChars,
  missingCriticalTexts,
  missingNumbers,
  unsupportedNumbers,
} from "./material-ingestion-inventory.js";
import type {
  ExperienceMaterialChunkView,
  ExperienceMaterialCommitResult,
  ExperienceMaterialCommitter,
  ExperienceMaterialSource,
  ExperienceMaterialTarget,
  RejectedMaterialChunk,
} from "./material-ingestion-types.js";
import { assertSingleEducationPeriod } from "./material-partition.js";
import { validateMaterialTarget } from "./create-input-validation.js";
import { MaterialSourceReader } from "./material-source-reader.js";

/** Pages of a PDF are short: several fit in one answer. Much more would not fit in a reply. */
const MAX_OPEN_CHARS = 9_000;

interface MaterialChunkState extends ExperienceMaterialChunkView {
  recordedText?: string;
}

interface MaterialSession {
  id: string;
  sourceHash: string;
  sourceLabel: string;
  target: ExperienceMaterialTarget;
  capturedAt: string;
  chunks: MaterialChunkState[];
  /** How many chunks the assistant has been given, from the first one on. */
  shown: number;
  committing: boolean;
}

export type MaterialRecordResult =
  | {
      done: false;
      /** Every submitted chunk passed. */
      accepted: boolean;
      rejected: RejectedMaterialChunk[];
      /** Given earlier and still to be written. */
      waitingChunkIds: string[];
      /** Given now for the first time. */
      chunks: ExperienceMaterialChunkView[];
    }
  | { done: true; accepted: true; result: ExperienceMaterialCommitResult };

export class ExperienceMaterialIngestionStore {
  readonly #sessions = new Map<string, MaterialSession>();
  readonly #source: MaterialSourceReader;

  public constructor(
    files: SelectedFileRegistry,
    private readonly committer: ExperienceMaterialCommitter,
    browser?: BrowserPageReader,
    currentUserText?: () => string | undefined,
  ) {
    this.#source = new MaterialSourceReader(files, browser, currentUserText);
  }

  public async begin(
    source: ExperienceMaterialSource,
    target: ExperienceMaterialTarget,
  ): Promise<{ sessionId: string; chunks: ExperienceMaterialChunkView[] }> {
    validateMaterialTarget(target);
    const material = await this.#source.read(source);
    if (target.kind === "new" && target.category === "education") {
      assertSingleEducationPeriod(material.chunks.map((chunk) => chunk.text).join("\n"));
    }
    // Numbered here: each selected passage counts its own chunks from one.
    const chunks = material.chunks.map((chunk, index): MaterialChunkState => ({
      chunkId: `chunk-${index + 1}`,
      label: chunk.label,
      text: chunk.text,
      index,
      total: material.chunks.length,
      numbers: materialNumbers(chunk.text),
      criticalTexts: materialCriticalTexts(chunk.text),
      minimumDetailChars: minimumDetailChars(chunk.text.length),
    }));
    if (!chunks.length) throw new Error("材料没有可沉淀的文本");
    const session: MaterialSession = {
      id: randomUUID(), sourceHash: material.sourceHash, sourceLabel: material.sourceLabel,
      target: structuredClone(target), capturedAt: new Date().toISOString(),
      chunks, shown: 0, committing: false,
    };
    this.#sessions.set(session.id, session);
    return { sessionId: session.id, chunks: showMore(session) };
  }

  /** Each chunk is checked on its own: one that does not pass sends back only itself. */
  public async record(input: {
    sessionId: string;
    chunks: ReadonlyArray<{ chunkId: string; detailedText: string }>;
  }): Promise<MaterialRecordResult> {
    const session = this.#sessions.get(input.sessionId);
    if (!session) throw new Error("材料沉淀会话不存在或已结束");
    if (session.committing) throw new Error("材料正在写入经历，请等待本次写入结果后再继续");
    const submitted = input.chunks.map(({ chunkId, detailedText }) => {
      const chunk = session.chunks.slice(0, session.shown).find((entry) => entry.chunkId === chunkId);
      if (!chunk) throw new Error("材料分块已变化，请按宿主返回的当前分块继续");
      return { chunk, detailedText: detailedText.trim() };
    });
    const allowedText = session.chunks.map((entry) => entry.text).join("\n");
    const rejected: RejectedMaterialChunk[] = [];
    for (const { chunk, detailedText } of submitted) {
      const gaps = {
        missingNumbers: missingNumbers(chunk.numbers, detailedText),
        unsupportedNumbers: unsupportedNumbers(detailedText, allowedText),
        missingCriticalTexts: missingCriticalTexts(chunk.criticalTexts, detailedText),
      };
      if (detailedText.length < chunk.minimumDetailChars || Object.values(gaps).some((gap) => gap.length)) {
        delete chunk.recordedText;
        rejected.push({ chunk: view(chunk), ...gaps });
      } else {
        chunk.recordedText = detailedText;
      }
    }
    const open = session.chunks.filter((chunk) => chunk.recordedText === undefined);
    if (open.length) {
      const refused = new Set(rejected.map(({ chunk }) => chunk.chunkId));
      const waitingChunkIds = open.filter((chunk) => chunk.index < session.shown && !refused.has(chunk.chunkId))
        .map((chunk) => chunk.chunkId);
      return { done: false, accepted: !rejected.length, rejected, waitingChunkIds, chunks: showMore(session) };
    }
    // The session stays until the commit succeeds, so a failure can be retried with the same call.
    session.committing = true;
    try {
      const result = await this.commit(session);
      this.#sessions.delete(session.id);
      return { done: true, accepted: true, result };
    } finally {
      session.committing = false;
    }
  }

  private commit(session: MaterialSession): Promise<ExperienceMaterialCommitResult> {
    return this.committer.commit({
      target: structuredClone(session.target),
      sourceHash: session.sourceHash,
      sourceLabel: session.sourceLabel,
      capturedAt: session.capturedAt,
      numberCount: new Set(session.chunks.flatMap((chunk) => chunk.numbers)).size,
      criticalOutputCount: new Set(
        session.chunks.flatMap((chunk) => chunk.criticalTexts),
      ).size,
      sections: session.chunks.map((chunk) => ({
        label: chunk.label,
        text: chunk.recordedText ?? "",
      })),
    });
  }
}

/** Gives the next chunks as long as what is still to be written stays within one reply. */
function showMore(session: MaterialSession): ExperienceMaterialChunkView[] {
  let openChars = session.chunks.slice(0, session.shown)
    .reduce((sum, chunk) => sum + (chunk.recordedText === undefined ? chunk.text.length : 0), 0);
  const shown: ExperienceMaterialChunkView[] = [];
  for (const chunk of session.chunks.slice(session.shown)) {
    if (openChars && openChars + chunk.text.length > MAX_OPEN_CHARS) break;
    openChars += chunk.text.length;
    shown.push(view(chunk));
  }
  session.shown += shown.length;
  return shown;
}

function view(chunk: MaterialChunkState): ExperienceMaterialChunkView {
  const { recordedText: _recorded, ...value } = chunk;
  return structuredClone(value);
}
