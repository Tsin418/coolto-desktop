import type { ExperienceCreateInput } from "../api/types.js";
import type { ExperienceMaterialTarget } from "./material-ingestion-types.js";
import type { ExperienceProposalSnapshot } from "./maintenance-types.js";
import {
  experienceValidationIssues,
  type ExperienceValidationIssue,
} from "./validation.js";

/**
 * Editor rules (`experienceValidationIssues`) for an Experience that is about
 * to be created outside the create proposal (import, material deposit), so it
 * can never store a record that later edit/archive would reject.
 */
export function experienceCreateInputIssues(
  input: ExperienceCreateInput,
): ExperienceValidationIssue[] {
  return experienceValidationIssues(createSnapshot(input));
}

export function validateExperienceCreateInput(input: ExperienceCreateInput): void {
  const issue = experienceCreateInputIssues(input)[0];
  if (issue) throw new Error(issue.message);
}

/**
 * Validates a new material-deposit target before any chunk is processed. The
 * body is produced by the host at commit time, so only its fields are checked
 * here; the field mapping mirrors `LocalExperienceMaterialCommitter`.
 */
export function validateMaterialTarget(target: ExperienceMaterialTarget): void {
  if (target.kind !== "new") return;
  const issue = experienceCreateInputIssues({
    category: target.category,
    title: target.title,
    content: "",
    ...(target.organization ? { organization: target.organization } : {}),
    ...(target.role ? { role: target.role } : {}),
    ...(target.location ? { location: target.location } : {}),
    ...(target.startDate ? { startDate: target.startDate } : {}),
    ...(target.endDate ? { endDate: target.endDate } : {}),
    tags: target.tags,
  }).find((item) => item.field !== "content");
  if (issue) throw new Error(issue.message);
}

function createSnapshot(input: ExperienceCreateInput): ExperienceProposalSnapshot {
  return {
    id: "",
    category: input.category,
    title: input.title,
    content: input.content,
    organization: input.organization ?? null,
    role: input.role ?? null,
    location: input.location ?? null,
    startDate: input.startDate ?? null,
    endDate: input.endDate ?? null,
    tags: input.tags ?? [],
    resumeSectionKey: input.resumeSectionKey ?? null,
    resumeSectionLabel: input.resumeSectionLabel ?? null,
    status: input.status ?? "active",
    revisionId: "",
    revisionHash: "",
  };
}
