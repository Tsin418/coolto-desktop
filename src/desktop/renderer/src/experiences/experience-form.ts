import type {
  ExperienceCreateInput,
  ExperienceDetail,
  ExperienceUpdateInput,
} from "../../../../api/types.js";
import type {
  ExperienceEditChanges,
  ExperienceProposalSnapshot,
} from "../../../../experience/maintenance-types.js";
import type { ExperienceKind } from "../../../../experience/experience-kind.js";
import { fieldsForExperienceKind } from "../../../../experience/experience-kind.js";
import {
  experienceValidationIssues,
  type ExperienceValidationField,
} from "../../../../experience/validation.js";
import { dateMode, dateValue, type EndDateMode, type StartDateMode } from "./experience-date-modes.js";
import { joinMaterialMarkers, splitMaterialMarkers } from "../../../../experience/material-content.js";

export type { EndDateMode, StartDateMode } from "./experience-date-modes.js";

export interface ExperienceFormDraft {
  category: ExperienceDetail["category"];
  title: string;
  organization: string;
  role: string;
  location: string;
  resumeSectionKey: string | null;
  resumeSectionLabel: string | null;
  startMode: StartDateMode;
  startValue: string;
  endMode: EndDateMode;
  endValue: string;
  tags: string[];
  tagInput: string;
  content: string;
  /** Lines the app keeps below the text; hidden in the form, saved back with it. */
  contentMarkers: string;
  status: ExperienceDetail["status"];
}

export type ExperienceFormErrors = Partial<
  Record<ExperienceValidationField, string>
>;

export function cloneExperienceDraft(
  draft: ExperienceFormDraft,
): ExperienceFormDraft {
  return { ...draft, tags: [...draft.tags] };
}

export function emptyExperienceDraft(): ExperienceFormDraft {
  return {
    category: "work",
    title: "",
    organization: "",
    role: "",
    location: "",
    resumeSectionKey: null,
    resumeSectionLabel: null,
    startMode: "none",
    startValue: "",
    endMode: "none",
    endValue: "",
    tags: [],
    tagInput: "",
    content: "",
    contentMarkers: "",
    status: "active",
  };
}

export function draftFromExperience(
  experience: ExperienceDetail,
): ExperienceFormDraft {
  const start = dateMode(experience.startDate);
  const end = experience.endDate === "present"
    ? { mode: "present" as const, value: "" }
    : dateMode(experience.endDate);
  const { text, markers } = splitMaterialMarkers(experience.currentRevision?.content ?? "");
  return {
    category: experience.category,
    title: experience.title,
    organization: experience.organization ?? "",
    role: experience.role ?? "",
    location: experience.location ?? "",
    resumeSectionKey: experience.resumeSectionKey ?? null,
    resumeSectionLabel: experience.resumeSectionLabel ?? null,
    startMode: start.mode,
    startValue: start.value,
    endMode: end.mode,
    endValue: end.value,
    tags: [...experience.tags],
    tagInput: "",
    content: text,
    contentMarkers: markers,
    status: experience.status,
  };
}

export function experienceFormErrors(
  draft: ExperienceFormDraft,
): ExperienceFormErrors {
  const errors: ExperienceFormErrors = {};
  for (const issue of experienceValidationIssues(snapshot(draft))) {
    errors[issue.field] ??= issue.message;
  }
  return errors;
}

export function toExperienceCreateInput(
  draft: ExperienceFormDraft,
): ExperienceCreateInput {
  const value = normalized(draft);
  return {
    category: value.category,
    title: value.title,
    content: value.content,
    ...(value.organization ? { organization: value.organization } : {}),
    ...(value.role ? { role: value.role } : {}),
    ...(value.location ? { location: value.location } : {}),
    ...(value.startDate ? { startDate: value.startDate } : {}),
    ...(value.endDate ? { endDate: value.endDate } : {}),
    tags: value.tags,
    ...(value.resumeSectionKey ? { resumeSectionKey: value.resumeSectionKey } : {}),
    ...(value.resumeSectionLabel ? { resumeSectionLabel: value.resumeSectionLabel } : {}),
  };
}

export function toExperienceUpdateInput(
  draft: ExperienceFormDraft,
): ExperienceUpdateInput {
  const value = normalized(draft);
  return {
    category: value.category,
    title: value.title,
    content: value.content,
    organization: value.organization || null,
    role: value.role || null,
    location: value.location || null,
    startDate: value.startDate,
    endDate: value.endDate,
    tags: value.tags,
    resumeSectionKey: value.resumeSectionKey,
    resumeSectionLabel: value.resumeSectionLabel,
    status: value.status,
  };
}

// Only the fields changed since `loaded` was opened, pinned to the version it
// showed, so a save cannot replay a stale form over newer writes.
export function toExperienceEditChanges(
  loaded: ExperienceDetail,
  draft: ExperienceFormDraft,
): ExperienceEditChanges {
  const before: Record<string, unknown> = {
    ...toExperienceUpdateInput(draftFromExperience(loaded)),
  };
  const changed = Object.entries(toExperienceUpdateInput(draft))
    .filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(before[key]));
  return {
    ...Object.fromEntries(changed),
    base: { revisionId: loaded.currentRevisionId, updatedAt: loaded.updatedAt },
  };
}

export function sameExperienceDraft(
  left: ExperienceFormDraft,
  right: ExperienceFormDraft,
): boolean {
  return JSON.stringify(toExperienceUpdateInput(left))
    === JSON.stringify(toExperienceUpdateInput(right));
}

export function normalizeExperienceTags(
  tags: string[],
  pending = "",
): string[] {
  const result: string[] = [];
  const keys = new Set<string>();
  for (const raw of [...tags, ...pending.split(/[,，]/u)]) {
    const label = raw.normalize("NFKC").trim();
    const key = label.toLowerCase();
    if (label && !keys.has(key)) {
      keys.add(key);
      result.push(label);
    }
  }
  return result;
}

function snapshot(draft: ExperienceFormDraft): ExperienceProposalSnapshot {
  const value = normalized(draft);
  return {
    id: "form",
    category: value.category,
    title: value.title,
    content: value.content,
    organization: value.organization || null,
    role: value.role || null,
    location: value.location || null,
    startDate: value.startDate,
    endDate: value.endDate,
    tags: value.tags,
    resumeSectionKey: value.resumeSectionKey,
    resumeSectionLabel: value.resumeSectionLabel,
    status: value.status,
    revisionId: "form-revision",
    revisionHash: "form-revision-hash",
  };
}

function normalized(draft: ExperienceFormDraft) {
  return {
    category: draft.category,
    title: draft.title.trim(),
    content: joinMaterialMarkers(draft.content.trim(), draft.contentMarkers),
    organization: draft.organization.trim(),
    role: draft.role.trim(),
    location: draft.location.trim(),
    startDate: dateValue(draft.startMode, draft.startValue),
    endDate: dateValue(draft.endMode, draft.endValue),
    tags: normalizeExperienceTags(draft.tags, draft.tagInput),
    resumeSectionKey: draft.resumeSectionKey,
    resumeSectionLabel: draft.resumeSectionLabel,
    status: draft.status,
  };
}

export function patchForExperienceKind(kind: ExperienceKind): Partial<ExperienceFormDraft> {
  const fields = fieldsForExperienceKind(kind);
  return kind === "skills"
    ? {
        ...fields,
        organization: "", role: "", location: "",
        startMode: "none", startValue: "", endMode: "none", endValue: "",
      }
    : fields;
}
