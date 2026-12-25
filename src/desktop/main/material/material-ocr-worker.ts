import { OCR_CANCELLED_MESSAGE } from "../../../material/material-ocr-contract.js";
import type { MaterialOcrRequest, MaterialOcrResult } from "../../../material/material-ocr-service.js";
import { hasQuit } from "../quit-finish.js";
import { isOcrStage, OCR_STAGE_LIMIT_MS, OCR_STALLED_MESSAGE, type OcrStage } from "./material-ocr-stages.js";

/** What this class needs of Electron's UtilityProcess. */
export interface OcrProcess {
  postMessage(message: unknown): void;
  kill(): boolean;
  on(event: "message", listener: (value: unknown) => void): unknown;
  on(event: "exit", listener: (code: number) => void): unknown;
}

interface ElectronUtilityModule {
  utilityProcess: {
    fork(modulePath: string, args: string[], options: { serviceName: string }): OcrProcess;
  };
}

interface Job {
  request: MaterialOcrRequest;
  resolve: (result: MaterialOcrResult) => void;
  reject: (error: unknown) => void;
  attempt: number;
  stage: OcrStage;
  total: NodeJS.Timeout;
  step?: NodeJS.Timeout;
}

/** The first try and one more in a new process. */
const ATTEMPTS = 2;

/**
 * Runs one job at a time in a process of its own. A process that stops reporting is ended and the
 * job starts again in a new one; an engine that hangs cannot be stopped from inside.
 */
export class ElectronMaterialOcrWorker {
  #job: Job | undefined;
  #process: OcrProcess | undefined;
  #closed = false;
  readonly #fork: () => OcrProcess;

  public constructor(entryPath: string, fork: () => OcrProcess = () => forkUtility(entryPath)) {
    this.#fork = fork;
    this.#spawn();
  }

  public process(request: MaterialOcrRequest): Promise<MaterialOcrResult> {
    if (this.#closed) return Promise.reject(new Error("OCR worker 已关闭"));
    if (this.#job) return Promise.reject(new Error("OCR job 已经在处理中"));
    const { promise, resolve, reject } = Promise.withResolvers<MaterialOcrResult>();
    const timeoutMs = Math.max(1, Math.min(600_000, Date.parse(request.deadlineAt) - Date.now()));
    const total = setTimeout(() => {
      this.#end();
      this.#settle(new Error("OCR 超过 600 秒文档时限"));
    }, timeoutMs);
    this.#job = { request, resolve, reject, attempt: 1, stage: "start", total };
    this.#send();
    return promise;
  }

  /** Ends the process: a recognition that runs or hangs stops with it. */
  public async cancel(jobId: string): Promise<void> {
    if (this.#job?.request.jobId !== jobId) return;
    this.#end();
    this.#settle(new Error(OCR_CANCELLED_MESSAGE));
  }

  public async close(): Promise<void> {
    this.#closed = true;
    this.#end();
    this.#settle(new Error("OCR worker 已关闭"));
  }

  #send(): void {
    const job = this.#job;
    if (!job) return;
    try {
      if (!this.#process) this.#spawn();
      this.#watch("start");
      this.#process!.postMessage(job.request);
    } catch (error: unknown) {
      this.#end();
      this.#settle(error);
    }
  }

  #watch(stage: OcrStage): void {
    const job = this.#job;
    if (!job) return;
    job.stage = stage;
    clearTimeout(job.step);
    job.step = setTimeout(() => this.#again(`no progress for ${OCR_STAGE_LIMIT_MS[stage] / 1000}s`), OCR_STAGE_LIMIT_MS[stage]);
  }

  #again(reason: string): void {
    const job = this.#job;
    if (!job) return;
    console.error(`[material-ocr] ${reason} at step "${job.stage}", attempt ${job.attempt} of ${ATTEMPTS}`);
    this.#end();
    if (job.attempt >= ATTEMPTS) {
      this.#settle(new Error(OCR_STALLED_MESSAGE));
      return;
    }
    job.attempt += 1;
    this.#send();
  }

  #settle(error: unknown, result?: MaterialOcrResult): void {
    const job = this.#job;
    if (!job) return;
    this.#job = undefined;
    clearTimeout(job.total);
    clearTimeout(job.step);
    if (result) job.resolve(result);
    else job.reject(error);
  }

  /** Ends the current process; what it still says is ignored. */
  #end(): void {
    const current = this.#process;
    this.#process = undefined;
    current?.kill();
  }

  #spawn(): void {
    const current = this.#fork();
    this.#process = current;
    current.on("message", (value: unknown) => this.#message(current, value));
    current.on("exit", (code: number) => {
      // Electron ends the process while Coolto quits; the job is taken up again at the next start.
      if (current !== this.#process || hasQuit()) return;
      this.#process = undefined;
      this.#again(`process exited with ${code}`);
    });
  }

  #message(current: OcrProcess, value: unknown): void {
    const job = this.#job;
    if (current !== this.#process || !job || !isWorkerMessage(value)) return;
    if (value.jobId !== job.request.jobId || value.generation !== job.request.generation) return;
    if (isOcrStage(value.stage)) this.#watch(value.stage);
    else if (value.error) this.#settle(new Error(value.error));
    else if (value.result) this.#settle(undefined, value.result);
  }
}

function forkUtility(entryPath: string): OcrProcess {
  const { utilityProcess } = require("electron") as ElectronUtilityModule;
  return utilityProcess.fork(entryPath, [], { serviceName: "coolto-material-ocr" });
}

function isWorkerMessage(value: unknown): value is {
  jobId: string;
  generation: number;
  stage?: unknown;
  result?: MaterialOcrResult;
  error?: string;
} {
  if (!value || typeof value !== "object") return false;
  const message = value as Record<string, unknown>;
  return typeof message.jobId === "string" && Number.isSafeInteger(message.generation)
    && (message.result === undefined || typeof message.result === "object")
    && (message.error === undefined || typeof message.error === "string");
}
