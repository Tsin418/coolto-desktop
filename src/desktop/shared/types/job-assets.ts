import type { JobPage } from "../../../jd/page/job-page-types.js";
import type { JobRepositorySnapshot } from "../../../job-assets/repository-types.js";
import type {
  JdFormInput,
  JdProposalResult,
  JdWriteProposal,
} from "../../../jd/library-types.js";

export type {
  JdDuplicate,
  JdFormInput,
  JdProposalKind,
  JdProposalResult,
  JdWriteProposal,
} from "../../../jd/library-types.js";

export type { JobPage, JobPageLink } from "../../../jd/page/job-page-types.js";

/** A resume as a person sees it: the saved one, its local draft, or both. */
export interface ResumeTarget {
  resumeId?: string | null | undefined;
  artifactId?: string | null | undefined;
}
export interface ResumeCopyResult { resumeId: string | null; artifactId: string | null }
/** With `applications` above zero the resume stays: an application names it. */
export interface ResumeDeleteProposal { id: string; applications: number }

export interface JobAssetsDesktopApi {
  get(): Promise<JobRepositorySnapshot>;
  /** Reads the job behind a public link into the form; nothing is saved. */
  readJobPage(url: string): Promise<JobPage>;
  /** Cancels every link being read. */
  stopReadingJobPages?(): Promise<void>;
  /** A link whose page needs a browser is now being opened in the background. */
  onJobPageOpening?(listener: (url: string) => void): () => void;
  /** The page a text just pasted was copied from; null when the clipboard does not say or it is a list or chat. */
  pastedSource(text: string): Promise<string | null>;
  prepareJdCreate(input: JdFormInput): Promise<JdWriteProposal>;
  prepareJdUpdate(input: { jdId: string; changes: JdFormInput }): Promise<JdWriteProposal>;
  prepareJdStatus(input: { jdId: string; archived: boolean }): Promise<JdWriteProposal>;
  prepareJdDelete(jdId: string): Promise<JdWriteProposal>;
  executeJdProposal(proposalId: string): Promise<JdProposalResult>;
  renameResume(input: ResumeTarget & { title: string }): Promise<void>;
  copyResume(input: ResumeTarget & { title: string }): Promise<ResumeCopyResult>;
  prepareResumeDelete(target: ResumeTarget): Promise<ResumeDeleteProposal>;
  executeResumeDelete(proposalId: string): Promise<void>;
}
