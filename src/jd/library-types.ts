import type { JdRequirementLines } from "./requirement-lines.js";

/** What a person fills in to keep a job; only the title and the text are needed. */
export interface JdFormInput extends JdRequirementLines {
  title: string;
  rawText: string;
  company: string | null;
  location: string | null;
  sourceUrl: string | null;
  /** Where a new job's text came from; a job typed into the form has none. */
  sourceKind?: "pasted" | "imported";
}

export type JdProposalKind = "create" | "update" | "archive" | "restore" | "delete";
export type JdDuplicateReason = "same_text" | "same_url" | "same_title_company";

export interface JdDuplicate {
  jdId: string;
  title: string;
  company: string | null;
  reason: JdDuplicateReason;
  /** Under the same address, or as a posting of its own on the same site, as for another city. */
  page?: "same" | "another";
  /** The saved job was only recorded, as from an application, and has no description yet. */
  withoutText?: true;
}

/** What else on this computer refers to the job. */
export interface JdLinkCounts {
  resumes: number;
  applications: number;
}

export interface JdWriteProposal {
  id: string;
  kind: JdProposalKind;
  jdId: string | null;
  current: JdFormInput | null;
  next: JdFormInput | null;
  duplicate: JdDuplicate | null;
  links: JdLinkCounts;
  preparedAt: string;
}

export interface JdProposalResult {
  jdId: string;
  title: string;
  kind: JdProposalKind;
}
