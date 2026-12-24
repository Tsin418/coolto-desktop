import type { ChosenResumeFile } from "../../../browser/resume-upload-approval.js";
import { resumePdfFilename } from "../../../resume/export/filename.js";
import type { ResumePdfCompilation, ResumePdfCompiler } from "../../../resume/export/types.js";
import type { ResumePdfPostflightResult } from "../../../resume/pdf-postflight.js";
import type { ResumePublicationGateway } from "../../../resume/save/types.js";
import type { ResumeStructure } from "../../../resume/types.js";
import { isShortfallCode } from "../../../resume/workspace/below-standard-delivery.js";
import { resumeShortfallReason } from "../../../resume/workspace/blocked-reason.js";

type SavedResume = Awaited<ReturnType<ResumePublicationGateway["getResume"]>>;
export type VerifyResumePdf = (
  pdf: Uint8Array, structure: ResumeStructure, options?: { anyPageCount?: boolean },
) => Promise<ResumePdfPostflightResult>;

export interface PrintedResume {
  pdf: Uint8Array;
  pageCount: number;
  /** Why it is below standard, in plain words; empty when it is not. */
  shortfalls: string[];
}

/** More than one page is the user's choice. Any other failure means that the page itself is broken. */
const PAGE_CODES: ReadonlySet<string> = new Set(["multiple_pages", "page_overflow", "page_overfilled"]);

/**
 * PDFs of saved resumes for a card that the user answers: the card names the pages and what is
 * below standard, so both are allowed. A run without the user has its own, stricter check.
 */
export class LibraryResumePrints {
  /** The card is made and answered from the same print. */
  #last: { key: string; printed: Promise<PrintedResume> } | undefined;

  public constructor(
    private readonly resumes: Pick<ResumePublicationGateway, "getResume">,
    private readonly compiler: Pick<ResumePdfCompiler, "compileForPdf">,
    private readonly verify: VerifyResumePdf,
  ) {}

  public async describe(id: string): Promise<ChosenResumeFile> {
    const { resume, printed } = await this.print(id);
    return {
      title: resume.title, filename: resumePdfFilename(resume.title, resume.structured.contact?.name), hash: resume.contentHash,
      pageCount: printed.pageCount,
      ...(printed.shortfalls.length ? { shortfalls: printed.shortfalls } : {}),
    };
  }

  public async print(id: string): Promise<{ resume: SavedResume; printed: PrintedResume }> {
    const resume = await this.resumes.getResume(id);
    if (resume.status !== "active") {
      throw new Error("这份简历已归档，不能上传；请先取消归档，或换一份");
    }
    const key = `${id}:${resume.contentHash}`;
    if (this.#last?.key !== key) {
      const printed = this.#compile(resume);
      this.#last = { key, printed };
      printed.catch(() => { if (this.#last?.printed === printed) this.#last = undefined; });
    }
    return { resume, printed: await this.#last.printed };
  }

  async #compile(resume: SavedResume): Promise<PrintedResume> {
    const { pdf, result } = await this.compiler.compileForPdf(resume.structured, undefined, false, true);
    const codes = (result.violations ?? []).map(({ code }) => code);
    if (codes.some((code) => !PAGE_CODES.has(code) && !isShortfallCode(code))) {
      throw new Error("这份简历现在不能生成完整的 PDF，没有上传；请在预览里打开它检查，或重新启动 Coolto 后再试");
    }
    const { pageCount } = await this.verify(pdf, resume.structured, { anyPageCount: true }).catch((cause: unknown) => {
      throw new Error("这份简历生成的 PDF 缺少文字或字体，没有上传", { cause });
    });
    return { pdf, pageCount: pageCount ?? result.pageCount, shortfalls: shortfallsOf(resume, codes) };
  }
}

function shortfallsOf(resume: SavedResume, measured: readonly ResumePdfCompilation["result"]["violations"][number]["code"][]): string[] {
  const saved = resume.qualityStatus === "passed" ? [] : (resume.qualityIssues ?? [])
    .map(({ code, message }) => isShortfallCode(code) ? resumeShortfallReason(code) : message)
    .filter((message): message is string => typeof message === "string" && message.trim() !== "");
  const reasons = [...new Set([...saved, ...measured.map(resumeShortfallReason)])];
  return reasons.length || resume.qualityStatus === "passed" ? reasons : ["没有通过质量检查"];
}
