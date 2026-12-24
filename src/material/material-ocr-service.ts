import type { MaterialRepository, MaterialOcrSegmentRecord } from "./material-repository.js";
import type { MaterialOcrBinding } from "./material-repository.js";
import type { MaterialMediaKind } from "./material-types.js";
import type { OCRConfidenceV1, OCRTrustPolicyV1 } from "./material-ocr-confidence.js";
import {
  assertCurrentOcrJob,
  assertOcrBinding,
  markOcrAbandoned,
  markOcrFailed,
  OCR_CANCELLED_MESSAGE,
  requeueInterruptedOcr,
  MAX_OCR_INPUT_BYTES,
  ocrResultHash,
  validateOcrResult,
} from "./material-ocr-contract.js";
import { completedOcrRecord } from "./material-ocr-completion.js";

const DEFAULT_POLICY: OCRTrustPolicyV1 = {
  schema: "material.ocr-trust-policy",
  version: 1,
  minimumOverallConfidence: 0.8,
  minimumSegmentConfidence: 0.75,
};

export interface MaterialOcrRequest {
  jobId: string;
  materialId: string;
  contentHash: string;
  contentVersion: number;
  mediaKind: MaterialMediaKind;
  generation: number;
  bytes: Uint8Array;
  deadlineAt: string;
  /** Only these pages of a scanned PDF; without it, all of them. */
  pages?: number[];
}

export interface MaterialOcrResult {
  text: string;
  /** The text of each page that was read, in their order. */
  pageTexts?: string[];
  overallConfidence: number;
  segments: MaterialOcrSegmentRecord[];
  engine: { name: string; version: string };
}

export interface MaterialOcrWorkerPort {
  process(request: MaterialOcrRequest): Promise<MaterialOcrResult>;
  cancel(jobId: string): Promise<void>;
  close(): Promise<void>;
}

export interface MaterialOcrServiceOptions {
  policy?: OCRTrustPolicyV1;
  now?: () => string;
  expiresInMs?: number;
}

/** A waiting job holds no bytes and no deadline: both are taken when the job starts. */
type QueuedOcrRequest = Omit<MaterialOcrRequest, "bytes" | "deadlineAt">;
const OCR_DOCUMENT_TIME_MS = 600_000;

/** One OCR job runs at a time; every other request waits its turn instead of being refused. */
export class MaterialOcrService {
  readonly #queue: Array<{ materialId: string; request: QueuedOcrRequest; resolve: (result: MaterialOcrResult) => void; reject: (error: unknown) => void }> = [];
  readonly #jobs = new Map<string, Promise<MaterialOcrResult>>();
  readonly #materialJobs = new Map<string, string>();
  readonly #generations = new Map<string, number>();
  #active = false;
  /** Running jobs the user gave up; their result is not kept. */
  readonly #cancelled = new Set<string>();
  /** How often each material was cancelled: a request still being read learns of it this way. */
  readonly #cancels = new Map<string, number>();
  readonly #policy: OCRTrustPolicyV1;
  readonly #now: () => string;
  readonly #expiresInMs: number;
  #closed = false;

  public constructor(
    private readonly repository: MaterialRepository,
    private readonly worker: MaterialOcrWorkerPort,
    options: MaterialOcrServiceOptions = {},
  ) {
    this.#policy = options.policy ?? DEFAULT_POLICY;
    this.#now = options.now ?? (() => new Date().toISOString());
    this.#expiresInMs = options.expiresInMs ?? 30 * 24 * 60 * 60 * 1000;
  }

  public async process(materialId: string): Promise<MaterialOcrResult> {
    if (this.#closed) throw new Error("OCR 服务已关闭");
    const cancels = this.#cancels.get(materialId);
    const current = await this.repository.get(materialId);
    if (this.#cancels.get(materialId) !== cancels) throw new Error(OCR_CANCELLED_MESSAGE);
    if (!current) throw new Error(`Material ${materialId} 不存在`);
    if (this.#closed) throw new Error("OCR 服务已关闭");
    const existingJob = this.#materialJobs.get(current.asset.identity.materialId);
    if (existingJob) {
      const previous = this.#jobs.get(existingJob);
      if (previous) return previous;
      this.#materialJobs.delete(current.asset.identity.materialId);
    }
    if (current.bytes.byteLength > MAX_OCR_INPUT_BYTES) throw new Error("OCR 输入超过 20 MiB");
    const normalizedId = current.asset.identity.materialId;
    const generation = (this.#generations.get(normalizedId) ?? 0) + 1;
    this.#generations.set(normalizedId, generation);
    const jobId = `ocr-${normalizedId}-${generation}-${Date.now()}`;
    const request: QueuedOcrRequest = {
      jobId, materialId: normalizedId, contentHash: current.asset.identity.contentHash,
      contentVersion: current.asset.identity.contentVersion,
      mediaKind: current.asset.metadata.mediaKind, generation,
    };
    const promise = new Promise<MaterialOcrResult>((resolve, reject) => {
      this.#queue.push({ materialId: normalizedId, request, resolve, reject });
      void this.#drain();
    });
    this.#jobs.set(jobId, promise);
    this.#materialJobs.set(normalizedId, jobId);
    try {
      return await promise;
    } finally {
      this.#jobs.delete(jobId);
      if (this.#materialJobs.get(normalizedId) === jobId) this.#materialJobs.delete(normalizedId);
    }
  }

  /** Restarts OCR that was still waiting or running when the app last closed. */
  public async resumePending(): Promise<void> {
    const waiting = (await this.repository.list())
      .filter((entry) => entry.lifecycleStatus === "queued");
    // A failure is stored on its own record; the other materials still get their turn.
    await Promise.allSettled(waiting.map((entry) => this.process(entry.asset.identity.materialId)));
  }

  public async confirm(materialId: string, correctedText?: string): Promise<void> {
    const current = await this.repository.get(materialId);
    if (!current?.asset.processing.ocr || !current.ocrBinding) throw new Error("材料没有待确认的 OCR 结果");
    if (!current.asset.processing.ocr.needsUserConfirmation) throw new Error("当前 OCR 不需要重复确认");
    assertOcrBinding(current.asset.identity.ownerId, current.asset.identity.contentHash, current.asset.identity.contentVersion, current.ocrBinding);
    if (current.asset.processing.ocr.expiresAt && Date.parse(current.asset.processing.ocr.expiresAt) <= Date.parse(this.#now())) {
      throw new Error("OCR 已过期，请重新处理");
    }
    const now = this.#now();
    if (correctedText !== undefined && correctedText.trim().length > 180_000) {
      throw new Error("修正后的 OCR 文本超过 180000 字符上限");
    }
    // Checked text does not expire: recognizing it again would discard the corrections.
    const ocr: OCRConfidenceV1 = { ...current.asset.processing.ocr, needsUserConfirmation: false, confirmedAt: now, expiresAt: null };
    const ocrText = correctedText?.trim() || current.ocrText;
    if (ocrText === null || ocr.engine === null || ocr.overallConfidence === null) throw new Error("OCR 结果绑定不完整，请重新处理");
    const ocrBinding: MaterialOcrBinding = {
      ...current.ocrBinding, confirmedAt: now,
      resultHash: ocrResultHash({ text: ocrText, overallConfidence: ocr.overallConfidence, segments: [...current.ocrSegments], engine: ocr.engine }),
    };
    await this.repository.save({
      ...current,
      asset: { ...current.asset, processing: { status: "completed", ocr } },
      lifecycleStatus: "ready",
      ocrText,
      ocrBinding,
    });
  }

  /** Stops a waiting or running job. One that nothing works on any more is marked as given up. */
  public async cancel(materialId: string): Promise<void> {
    this.#cancels.set(materialId, (this.#cancels.get(materialId) ?? 0) + 1);
    const jobId = this.#materialJobs.get(materialId);
    if (!jobId) {
      await markOcrAbandoned(this.repository, materialId);
      return;
    }
    const queuedIndex = this.#queue.findIndex((job) => job.request.jobId === jobId);
    if (queuedIndex >= 0) {
      const [job] = this.#queue.splice(queuedIndex, 1);
      if (!job) return;
      await markOcrFailed(this.repository, job.materialId, job.request, new Error(OCR_CANCELLED_MESSAGE));
      job.reject(new Error(OCR_CANCELLED_MESSAGE));
      return;
    }
    this.#cancelled.add(jobId);
    await this.worker.cancel(jobId);
  }

  public async close(): Promise<void> {
    if (this.#closed) return;
    this.#closed = true;
    const error = new Error("OCR 服务已关闭");
    for (const job of this.#queue.splice(0)) job.reject(error);
    await this.worker.close();
  }

  #assertWanted(jobId: string): void {
    if (this.#cancelled.has(jobId)) throw new Error(OCR_CANCELLED_MESSAGE);
  }

  async #drain(): Promise<void> {
    if (this.#active || this.#closed) return;
    const job = this.#queue.shift();
    if (!job) return;
    this.#active = true;
    try {
      const started = await this.repository.update(job.materialId, (record) => {
        assertCurrentOcrJob(record, job.request);
        return {
          ...record,
          lifecycleStatus: "processing",
          asset: { ...record.asset, processing: { status: "processing", ocr: null } },
          // The rerun discards the previous result; its text must not stay previewable or searchable.
          ocrText: null,
          ocrSegments: [],
          ocrBinding: undefined,
        };
      });
      assertCurrentOcrJob(started, job.request);
      this.#assertWanted(job.request.jobId);
      const request: MaterialOcrRequest = {
        ...job.request, bytes: Uint8Array.from(started.bytes),
        deadlineAt: new Date(Date.now() + OCR_DOCUMENT_TIME_MS).toISOString(),
      };
        const result = await this.worker.process(request);
        validateOcrResult(result);
        this.#assertWanted(job.request.jobId);
        const latest = await this.repository.get(job.materialId);
        if (!latest) throw new Error("材料已删除，OCR 结果已丢弃");
        assertCurrentOcrJob(latest, job.request);
        const now = this.#now();
        await this.repository.update(job.materialId, (record) => completedOcrRecord(record, result, {
          jobId: job.request.jobId, policy: this.#policy,
          expiresAt: new Date(Date.parse(now) + this.#expiresInMs).toISOString(),
        }));
      job.resolve(result);
    } catch (error: unknown) {
      await (this.#closed
        ? requeueInterruptedOcr(this.repository, job.materialId, job.request)
        : markOcrFailed(this.repository, job.materialId, job.request,
          this.#cancelled.has(job.request.jobId) ? new Error(OCR_CANCELLED_MESSAGE) : error)).catch(() => undefined);
      job.reject(error);
    } finally {
      this.#cancelled.delete(job.request.jobId);
      this.#active = false;
      void this.#drain();
    }
  }
}
