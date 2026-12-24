import { createRequire } from "node:module";
import { existsSync } from "node:fs";
import { join } from "node:path";

import type { MaterialOcrRequest, MaterialOcrResult } from "../../../material/material-ocr-service.js";
import type { MaterialOcrSegmentRecord } from "../../../material/material-repository.js";
import { ocrTextFromTsv } from "../../../material/material-ocr-text.js";
import type { MaterialMediaKind } from "../../../material/material-types.js";
import type { OcrStage } from "./material-ocr-stages.js";
import { MAX_OCR_PAGES, scannedPdfPages } from "./material-ocr-pdf-pages.js";
import { readablePicture } from "./material-ocr-picture.js";

const nodeRequire = createRequire(__filename);
const MAX_TEXT_CHARS = 180_000;
const MAX_SEGMENTS_PER_PAGE = 4_000;
const MAX_SEGMENTS = 20_000;
const MAX_PAGE_TIME_MS = 120_000;
const MAX_DOCUMENT_TIME_MS = 600_000;
/**
 * Each process reads the clock a little differently. A deadline of exactly 600 seconds arrives here
 * as 600.001 seconds now and then; refusing it left the material "processing".
 */
const CLOCK_SLACK_MS = 5_000;
/** Stops a runaway. The language data alone takes about 500 MB here, the largest picture 100 MB more. */
const MAX_WORKER_RSS = 1024 * 1024 * 1024;
const MEDIA_KINDS: Record<MaterialMediaKind, true> = {
  pdf: true, docx: true, text: true, markdown: true, png: true, jpg: true, jpeg: true, scanned_pdf: true,
};

interface UtilityParentPort {
  postMessage(message: unknown): void;
  on(event: "message", listener: (value: unknown) => void): void;
}

interface OCRWorker {
  recognize(image: Buffer, options?: unknown, output?: unknown): Promise<{ data: Record<string, unknown> }>;
  terminate(): Promise<void>;
}

interface TesseractModule {
  createWorker(langs: string, oem: number, options: Record<string, unknown>): Promise<OCRWorker>;
}

export function startMaterialOcrUtilityProcess(): void {
  const parentPort = (process as unknown as { parentPort?: UtilityParentPort }).parentPort;
  if (!parentPort) return;
  parentPort.postMessage({ jobId: "__boot", error: "ready" });
  parentPort.on("message", (event) => {
    const value = unwrapMessage(event);
    if (!isOcrRequest(value)) {
      // Under its own id, so that the host fails the job at once instead of waiting for it.
      parentPort.postMessage({ ...refusedJob(value), error: "OCR worker request rejected" });
      return;
    }
    // The host ends this process when a step takes too long; it has to know which step runs.
    const report = (stage: OcrStage): void =>
      parentPort.postMessage({ jobId: value.jobId, generation: value.generation, stage });
    report("picture");
    void run(value, report)
      .then((result) => parentPort.postMessage({ jobId: value.jobId, generation: value.generation, result }))
      .catch((error: unknown) => parentPort.postMessage({
        jobId: value.jobId, generation: value.generation,
        error: error instanceof Error ? error.message : String(error),
      }));
  });
}

async function run(request: MaterialOcrRequest, report: (stage: OcrStage) => void): Promise<MaterialOcrResult> {
  const deadline = Math.min(Date.parse(request.deadlineAt), Date.now() + MAX_DOCUMENT_TIME_MS);
  if (!Number.isFinite(deadline) || deadline <= Date.now()) throw new Error("OCR 文档已超过 600 秒时限");
  assertWorkerMemory();
  // A large picture is made smaller first: decoded, it does not fit beside the language data.
  const picture = request.mediaKind === "scanned_pdf" ? undefined
    : await readablePicture(Buffer.from(request.bytes), nodeRequire);
  assertWorkerMemory();
  report("engine");
  const tesseract = nodeRequire("tesseract.js") as TesseractModule;
  const workerPath = nodeRequire.resolve("tesseract.js/src/worker-script/node/index.js");
  const resources = await import("./material-ocr-resources.js").then((module) => module.inspectMaterialOcrResources(workerPath));
  const worker = await tesseract.createWorker("eng+chi_sim", 1, {
    langPath: resources.directory, cacheMethod: "none", gzip: false, workerPath: resources.workerPath,
  });
  try {
    const pages = picture ? [picture] : scannedPdfPages(request.bytes, nodeRequire, request.pages);
    const pageTexts: string[] = [];
    const segments: MaterialOcrSegmentRecord[] = [];
    let totalChars = 0;
    let pageNumber = 0;
    report("page");
    for await (const page of pages) {
      pageNumber += 1;
      const remaining = deadline - Date.now();
      if (remaining <= 0) throw new Error("OCR 文档已超过 600 秒时限");
      const result = await recognizePage(worker, page, Math.min(MAX_PAGE_TIME_MS, remaining));
      assertWorkerMemory();
      const text = ocrTextFromTsv(result.data.tsv);
      pageTexts.push(text);
      totalChars += text.length;
      if (totalChars > MAX_TEXT_CHARS) throw new Error("OCR 文本超过 180000 字符上限");
      const pageStart = segments.length;
      appendTsvSegments(segments, result.data.tsv, pageNumber, pageStart);
      if (segments.length - pageStart > MAX_SEGMENTS_PER_PAGE || segments.length > MAX_SEGMENTS) {
        throw new Error("OCR 片段超过上限");
      }
      report("page");
    }
    const overallConfidence = segments.length
      ? segments.reduce((sum, segment) => sum + segment.confidence, 0) / segments.length : 0;
    return { text: pageTexts.filter(Boolean).join("\n\n"), pageTexts, overallConfidence, segments,
      engine: { name: "tesseract-js-wasm", version: "7.0.0" } };
  } finally {
    await worker.terminate();
  }
}

async function recognizePage(
  worker: OCRWorker,
  image: Buffer,
  timeoutMs: number,
): Promise<{ data: Record<string, unknown> }> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      worker.recognize(image, {}, { text: false, tsv: true }),
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error("OCR 单页超过 120 秒时限")), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function appendTsvSegments(target: MaterialOcrSegmentRecord[], value: unknown, fallbackPage: number, pageStart: number): void {
  if (typeof value !== "string") return;
  for (const line of value.split(/\r?\n/u).slice(1)) {
    const columns = line.split("\t");
    if (columns.length < 12) continue;
    const page = Number(columns[1]) || fallbackPage;
    const left = Number(columns[6]); const top = Number(columns[7]);
    const width = Number(columns[8]); const height = Number(columns[9]);
    const confidence = Number(columns[10]) / 100;
    const text = columns.slice(11).join("\t").trim();
    if (!text || !Number.isFinite(confidence) || !Number.isFinite(left)
      || !Number.isFinite(top) || !Number.isFinite(width) || !Number.isFinite(height)) continue;
    if (target.length - pageStart >= MAX_SEGMENTS_PER_PAGE || target.length >= MAX_SEGMENTS) throw new Error("OCR 片段超过上限");
    target.push({ segmentId: `ocr-${page}-${target.length + 1}`, text,
      confidence: Math.max(0, Math.min(1, confidence)), page,
      bbox: { x: left, y: top, width: Math.max(0, width), height: Math.max(0, height) } });
  }
}

function unwrapMessage(value: unknown): unknown {
  return value && typeof value === "object" && "data" in value ? (value as { data: unknown }).data : value;
}

function isOcrRequest(value: unknown): value is MaterialOcrRequest {
  if (!isPlainObject(value)) return false;
  const keys = ["jobId", "materialId", "contentHash", "contentVersion", "mediaKind", "generation", "bytes", "deadlineAt"];
  if (Object.keys(value).some((key) => key !== "pages" && !keys.includes(key))) return false;
  if (value.pages !== undefined && !arePages(value.pages)) return false;
  if (keys.some((key) => !Object.hasOwn(value, key))) return false;
  const deadline = Date.parse(value.deadlineAt as string);
  return typeof value.jobId === "string" && value.jobId.length > 0 && typeof value.materialId === "string"
    && value.materialId.length > 0
    && /^[0-9a-f]{64}$/u.test(value.contentHash as string)
    && Number.isSafeInteger(value.contentVersion) && (value.contentVersion as number) > 0
    && typeof value.mediaKind === "string" && Object.hasOwn(MEDIA_KINDS, value.mediaKind)
    && Number.isSafeInteger(value.generation) && (value.generation as number) > 0
    && value.bytes instanceof Uint8Array && value.bytes.byteLength > 0 && value.bytes.byteLength <= 20 * 1024 * 1024
    && typeof value.deadlineAt === "string" && Number.isFinite(deadline)
    && deadline > Date.now() && deadline <= Date.now() + MAX_DOCUMENT_TIME_MS + CLOCK_SLACK_MS;
}

function refusedJob(value: unknown): { jobId: unknown; generation: unknown } {
  const request = isPlainObject(value) ? value : {};
  return { jobId: request.jobId ?? "__invalid", generation: request.generation };
}

function arePages(value: unknown): value is number[] {
  return Array.isArray(value) && value.length > 0 && value.length <= MAX_OCR_PAGES
    && value.every((page) => Number.isSafeInteger(page) && page > 0 && page <= MAX_OCR_PAGES);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function assertWorkerMemory(): void {
  if (process.memoryUsage().rss > MAX_WORKER_RSS) throw new Error("识别这份文件需要的内存过多，已停止");
}

export function defaultOcrResourceDirectory(): string {
  const local = join(process.cwd(), "build", "material-ocr");
  return existsSync(local) ? local : join(process.resourcesPath, "material-ocr");
}
