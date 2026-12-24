import type { ApprovalDraft } from "../approvals/types.js";

export const BROWSER_RESUME_UPLOAD_ACTION = "browser.resume_upload";

/** A resume the user keeps in the app: made here, or an original file they stored. */
export interface ChosenResumeFile {
  title: string;
  /** The file name the site receives. */
  filename: string;
  /** The version the card was shown for. */
  hash: string;
  pageCount?: number;
  /** Why a resume made here is below standard; the user decides on the card. */
  shortfalls?: string[];
}

export interface ChosenResumeSource {
  describe(id: string): Promise<ChosenResumeFile>;
  /** Writes the file for the upload; the path stays in the host. */
  stage(id: string, expected: ChosenResumeFile): Promise<string>;
}

export type ChosenResumeKind = "library" | "original";
export type ChosenResumeSources = Partial<Record<ChosenResumeKind, ChosenResumeSource>>;

export interface ResumeUploadPayload extends ChosenResumeFile {
  kind: ChosenResumeKind;
  id: string;
  fillId: string;
  fieldLabel: string;
  tabId: string;
  origin: string;
}

/** Most sites send a file the moment it is chosen, so this asks before, not in the review. */
export function createResumeUploadApprovalDraft(payload: ResumeUploadPayload): ApprovalDraft {
  return {
    actionType: BROWSER_RESUME_UPLOAD_ACTION,
    scopeKey: `${BROWSER_RESUME_UPLOAD_ACTION}:${payload.tabId}:${payload.fillId}`,
    risk: "external",
    title: "上传简历到当前网页",
    description: "确认后，这份简历会放进当前网页的文件栏。很多网站会立即开始上传。",
    preview: {
      summary: [
        { label: "文件", value: payload.filename },
        { label: "简历", value: payload.title },
        ...(payload.pageCount ? [{ label: "页数", value: String(payload.pageCount) }] : []),
        ...(payload.shortfalls?.length ? [{ label: "未达标原因", value: payload.shortfalls.join("、") }] : []),
        { label: "上传到", value: payload.origin },
        { label: "文件栏", value: payload.fieldLabel },
      ],
      warnings: [
        ...(payload.shortfalls?.length ? ["这份简历未达标。确认后，网站收到的就是它现在的样子。"] : []),
        "只会放入这一个文件，不会提交申请。",
      ],
    },
  };
}

export function readResumeUploadPayload(value: unknown): ResumeUploadPayload {
  const raw = value as Partial<Record<keyof ResumeUploadPayload, unknown>> | null;
  const texts = ["id", "title", "filename", "hash", "fillId", "fieldLabel", "tabId", "origin"] as const;
  if (!raw || texts.some((key) => typeof raw[key] !== "string") ||
      raw.kind !== "library" && raw.kind !== "original") throw new Error("简历上传确认无效");
  return raw as ResumeUploadPayload;
}
