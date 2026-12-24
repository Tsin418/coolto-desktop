import type { ResumeLibraryEntry } from "../../../../resume/library/types.js";

export type EmptyStateStage =
  | "ai_setup"
  | "experience_intake"
  | "general_resume"
  | "job_target"
  | "job_resume"
  | "application"
  | "active_search";

export interface EmptyStateFacts {
  /** False while no model service is set up: nothing in the chat can work before that. */
  aiReady?: boolean;
  experienceCount: number;
  generalResumeCount: number;
  deliveryResumeFileCount: number;
  /** Written resumes that can be sent, the general ones included. */
  resumeCount?: number;
  jdCount: number;
  applicationCount: number;
}

export function resolveEmptyStateStage(
  facts: EmptyStateFacts,
): EmptyStateStage {
  if (facts.aiReady === false) return "ai_setup";
  // An original resume, or an application made without either, is enough to go on with jobs.
  if (facts.experienceCount === 0 && facts.deliveryResumeFileCount === 0 && facts.applicationCount === 0) {
    return "experience_intake";
  }
  if (
    facts.generalResumeCount === 0 &&
    facts.deliveryResumeFileCount === 0 &&
    facts.jdCount === 0 &&
    facts.applicationCount === 0
  ) return "general_resume";
  if (facts.jdCount === 0) return "job_target";
  if (facts.applicationCount > 0) return "active_search";
  // There is a job, and nothing yet to apply with.
  const resumes = (facts.resumeCount ?? facts.generalResumeCount) + facts.deliveryResumeFileCount;
  return resumes === 0 ? "job_resume" : "application";
}

export function isAvailableResume(entry: ResumeLibraryEntry): boolean {
  return entry.cloud ? entry.cloud.status !== "archived" : entry.local?.generationReady === true;
}

/** The job saved last. Ids of saved jobs begin with the time they were made; the list itself is sorted by title. */
export function newestJob<Job extends { id: string }>(jobs: readonly Job[]): Job | undefined {
  const age = ({ id }: Job) => id[14] === "7" ? id : "";
  return [...jobs].sort((left, right) => age(right).localeCompare(age(left), "en"))[0];
}

export function isAvailableGeneralResume(
  entry: ResumeLibraryEntry,
): boolean {
  const cloudGeneral = Boolean(
    entry.cloud && entry.cloud.jdId === null && entry.cloud.status !== "archived",
  );
  const localGeneral = Boolean(
    entry.local?.generationStrategy === "general" &&
      entry.local.generationReady,
  );
  return cloudGeneral || localGeneral;
}

/** Where to choose a job to apply to. With nothing saved yet, the own list would be a dead end. */
export function tabToPickAJob(jobs: readonly { archived?: boolean | undefined }[]): "mine" | "search" {
  return jobs.some((job) => !job.archived) ? "mine" : "search";
}
