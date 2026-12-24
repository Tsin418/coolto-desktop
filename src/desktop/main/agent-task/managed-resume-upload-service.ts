import { createHash, randomUUID } from "node:crypto";
import {
  mkdir, readdir, rm, stat, writeFile,
} from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { localScopeKey } from "../../../privacy/local-scope.js";
import { browserUploadPath } from "../../../delivery-resume-files/upload-staging-path.js";

import type { AgentHarnessServices } from
  "../../../agent-task/agent-harness-services.js";
import type { ChosenResumeSource } from "../../../browser/resume-upload-approval.js";
import type { BrowserPageOperator } from "../../../browser/types.js";
import { resumePdfFilename } from "../../../resume/export/filename.js";
import { verifyResumePdfIntegrity } from "../../../resume/export/pdf-integrity.js";
import type { ResumePdfCompiler } from "../../../resume/export/types.js";
import type { ResumePublicationGateway } from "../../../resume/save/types.js";
import { renameAgentFile } from "./atomic-agent-file.js";
import { LibraryResumePrints, type VerifyResumePdf } from "./library-resume-prints.js";

export interface ManagedResumeUploadOptions {
  /** Same check the manual PDF export runs; injectable for tests. */
  verifyIntegrity?: VerifyResumePdf;
}

interface ResumePrint {
  title: string;
  /** Put in the file name, as the manual export does. */
  person: string | null | undefined;
  pdf: Uint8Array;
  pageCount: number;
}

interface StagedResume {
  filename: string;
  path: string;
  sha256: string;
  bytes: number;
  pageCount: number;
}

export class ManagedResumeUploadService {
  readonly #pending = new Map<string, Promise<StagedResume>>();
  readonly #ownerDirectory: string;
  readonly #verifyIntegrity: VerifyResumePdf;
  readonly #prints: LibraryResumePrints;

  public constructor(
    root: string,
    apiBaseUrl: string,
    ownerKey: string,
    private readonly harness: AgentHarnessServices,
    private readonly resumes: ResumePublicationGateway,
    private readonly compiler: ResumePdfCompiler,
    private readonly browser: BrowserPageOperator,
    options: ManagedResumeUploadOptions = {},
  ) {
    this.#ownerDirectory = join(root, localScopeKey(apiBaseUrl, ownerKey));
    this.#verifyIntegrity = options.verifyIntegrity ?? verifyResumePdfIntegrity;
    this.#prints = new LibraryResumePrints(resumes, compiler, this.#verifyIntegrity);
  }

  public async upload(conversationId: string, fillId: string) {
    const task = await this.#runningTask(conversationId);
    const active = await this.harness.grants.getActive(task.id);
    const policy = active.grant?.assetPolicy;
    if (!active.grant || active.revocation ||
        active.grant.jobCriteria.loopKind !== "resume_job_apply" ||
        typeof policy?.resumeId !== "string" ||
        typeof policy.resumeTitle !== "string" ||
        typeof policy.resumeContentHash !== "string") {
      throw new Error("当前 DelegationGrant 没有冻结可上传的 Resume");
    }
    const frozen = { id: policy.resumeId, title: policy.resumeTitle, contentHash: policy.resumeContentHash };
    const staged = await this.#stage(task.id, () => this.#frozenPdf(frozen));
    const outcome = await this.browser.uploadFile(fillId, [staged.path]);
    return {
      uploaded: !outcome.cancelled,
      ...(!outcome.cancelled && outcome.stopped ? { stopped: true } : {}),
      filename: staged.filename,
      sha256: staged.sha256,
      bytes: staged.bytes,
      pageCount: staged.pageCount,
    };
  }

  /** The same PDF for a chat: the user picks the resume and accepts a card that names it. */
  public chosenResumes(): ChosenResumeSource {
    return {
      describe: (id) => this.#prints.describe(id),
      // Keyed by content and name, so an edited or renamed resume never reuses the older file.
      stage: async (id, expected) => (await this.#stage(
        `chat-${createHash("sha256").update(`${id}:${expected.hash}:${expected.title}`).digest("hex")}`,
        async () => {
          const { resume, printed } = await this.#prints.print(id);
          if (resume.contentHash !== expected.hash) throw new Error("选定的简历版本已变化，没有上传");
          return { title: expected.title, person: resume.structured.contact?.name, pdf: printed.pdf, pageCount: printed.pageCount };
        },
      )).path,
    };
  }

  public async cleanupTask(taskId: string): Promise<void> {
    const path = this.#taskDirectory(taskId);
    this.#pending.delete(taskId);
    await rm(path, { recursive: true, force: true, maxRetries: 5 });
    // Folders staged before the short-name layout were named by the full task ID.
    await rm(this.#ownedDirectory(taskId), { recursive: true, force: true, maxRetries: 5 });
  }

  public async cleanupExpired(now = Date.now()): Promise<void> {
    const entries = await readdir(this.#ownerDirectory, { withFileTypes: true })
      .catch((error) => isMissing(error) ? [] : Promise.reject(error));
    for (const entry of entries) {
      if (!entry.isDirectory() || !safeTaskId(entry.name)) continue;
      const path = this.#ownedDirectory(entry.name);
      const info = await stat(path).catch(() => null);
      if (info && now - info.mtimeMs > 24 * 60 * 60 * 1_000) {
        for (const taskId of this.#pending.keys()) {
          if (taskDirectoryName(taskId) === entry.name) this.#pending.delete(taskId);
        }
        await rm(path, { recursive: true, force: true, maxRetries: 5 });
      }
    }
  }

  public async clearAll(): Promise<void> {
    this.#pending.clear();
    await rm(this.#ownerDirectory, { recursive: true, force: true, maxRetries: 5 });
  }

  async #stage(taskId: string, print: () => Promise<ResumePrint>): Promise<StagedResume> {
    const existing = this.#pending.get(taskId);
    if (existing) return existing;
    const operation = print().then((printed) => this.#write(taskId, printed)).catch((error) => {
      this.#pending.delete(taskId);
      throw error;
    });
    this.#pending.set(taskId, operation);
    return operation;
  }

  /** Nobody looks before this one is uploaded, so only a qualified page goes out. */
  async #frozenPdf(frozen: { id: string; title: string; contentHash: string }): Promise<ResumePrint> {
    const resume = await this.resumes.getResume(frozen.id);
    if (resume.status !== "active" || resume.qualityStatus !== "passed" ||
        resume.title !== frozen.title || resume.contentHash !== frozen.contentHash) {
      throw new Error("选定的简历已归档、未达标或版本已变化");
    }
    const compiled = await this.compiler.compileForPdf(resume.structured);
    if (!compiled.result.qualified || compiled.result.pageCount !== 1) {
      throw new Error("选定的简历当前不能生成合格的单页 PDF");
    }
    // The manual export runs the same check: a PDF with missing text never leaves the host.
    await this.#verifyIntegrity(compiled.pdf, resume.structured).catch((cause: unknown) => {
      throw new Error("选定的简历生成的 PDF 未通过完整性校验（文字缺失或版式不合格），已停止上传", { cause });
    });
    return {
      title: resume.title, person: resume.structured.contact?.name, pdf: compiled.pdf, pageCount: compiled.result.pageCount,
    };
  }

  async #write(taskId: string, { title, person, pdf, pageCount }: ResumePrint): Promise<StagedResume> {
    const directory = this.#taskDirectory(taskId);
    const filename = resumePdfFilename(title, person);
    const path = join(directory, filename);
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const temporary = join(directory, `.${randomUUID()}.tmp`);
    await writeFile(temporary, pdf, { mode: 0o600, flush: true });
    await renameAgentFile(temporary, path);
    return {
      filename, path: browserUploadPath(path), bytes: pdf.byteLength,
      sha256: createHash("sha256").update(pdf).digest("hex"), pageCount,
    };
  }

  async #runningTask(conversationId: string) {
    const task = await this.harness.tasks.findRunningByConversation(conversationId);
    if (!task) throw new Error("托管简历上传需要 running AgentTask");
    return task;
  }

  #taskDirectory(taskId: string): string {
    if (!safeTaskId(taskId)) throw new Error("AgentTask ID 无效");
    return this.#ownedDirectory(taskDirectoryName(taskId));
  }

  #ownedDirectory(name: string): string {
    const path = resolve(this.#ownerDirectory, name);
    if (dirname(path) !== resolve(this.#ownerDirectory)) {
      throw new Error("AgentTask 上传目录越界");
    }
    return path;
  }
}

/** 12 hex chars instead of the 36-char task ID: keeps the PDF path under Windows MAX_PATH. */
function taskDirectoryName(taskId: string): string {
  return createHash("sha256").update(taskId).digest("hex").slice(0, 12);
}

function safeTaskId(value: string): boolean {
  return /^[0-9a-z-]{1,200}$/iu.test(value);
}

function isMissing(error: unknown): boolean {
  return Boolean(error && typeof error === "object" && "code" in error &&
    (error as { code?: string }).code === "ENOENT");
}
