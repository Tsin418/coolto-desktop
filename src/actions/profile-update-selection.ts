import type { UserProfile } from "../api/types.js";
import {
  profileUpdateContactFields,
  type ProfileUpdateApprovalPayload,
} from "../profile/approval-draft.js";
import { changedProfileExtras } from "../profile/profile-extras.js";
import type { ProfileChangeSet } from "../profile/types.js";
import {
  normalizeResumeContact,
  type ResumeContactField,
  type ResumeContactFields,
} from "../resume/contracts/profile-contact.js";

/** Same per-field limit the prepare_profile_update tool schema enforces. */
const MAX_FIELD_CHARS = 320;
const EMPTY_CONTACT: ResumeContactFields = {
  fullName: null, phone: null, contactEmail: null, location: null,
  linkedinUrl: null, githubUrl: null, personalWebsite: null,
};
const CAREER_KEYS = [
  "currentTitle", "currentCompany", "yearsOfExperience", "careerStage",
  "careerTargets", "preferredLanguage", "resumeStyle",
] as const;

type OfferedField = ReturnType<typeof profileUpdateContactFields>[number];
interface Choice { field: ResumeContactField; value: string }

export type ProfileUpdatePlan =
  | { kind: "proposal" }
  | { kind: "none" }
  | { kind: "adjusted"; changes: ProfileChangeSet };

/**
 * Turns the approval card's selection into what to write. A present selection
 * is final: an absent or empty list writes no contact field. Edited values pass
 * the same rules as the proposal; fields the proposal did not offer are
 * rejected. Only callers that send no selection at all (CLI) write the
 * proposal exactly as prepared. Career changes are fixed rows on the card, so
 * accepting the card keeps them.
 */
export function planProfileUpdate(
  value: unknown,
  payload: ProfileUpdateApprovalPayload,
): ProfileUpdatePlan {
  if (value === undefined || value === null) return { kind: "proposal" };
  if (typeof value !== "object" || Array.isArray(value)) throw new Error("个人资料选择无效");
  const input = value as Record<string, unknown>;
  if (input.candidateIds !== undefined &&
      (!Array.isArray(input.candidateIds) || input.candidateIds.length)) {
    throw new Error("个人资料更新没有可勾选的经历");
  }
  const offered = new Map<string, OfferedField>(
    profileUpdateContactFields(payload.current, payload.next).map((field) => [field.field, field]),
  );
  const chosen = readChoices(input.profileFields);
  for (const { field } of chosen) {
    if (!offered.has(field)) throw new Error("只能确认当前提案中的个人资料字段");
  }
  const unchanged = chosen.length === offered.size && chosen.every(({ field, value: next }) =>
    next.trim() === offered.get(field)!.proposedValue);
  if (unchanged || !payload.next) return { kind: "proposal" };
  const changes: ProfileChangeSet = {
    ...contactChanges(chosen, offered, payload.current, payload.next),
    ...careerChanges(payload.current, payload.next),
  };
  return Object.keys(changes).length ? { kind: "adjusted", changes } : { kind: "none" };
}

function readChoices(value: unknown): Choice[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new Error("个人资料选择无效");
  const seen = new Set<string>();
  return value.map((item: unknown) => {
    const record = item && typeof item === "object" ? item as Record<string, unknown> : {};
    if (typeof record.field !== "string" || typeof record.value !== "string" || seen.has(record.field)) {
      throw new Error("个人资料选择无效");
    }
    seen.add(record.field);
    return { field: record.field as ResumeContactField, value: record.value };
  });
}

function contactChanges(
  chosen: readonly Choice[],
  offered: ReadonlyMap<string, OfferedField>,
  current: UserProfile,
  next: UserProfile,
): ProfileChangeSet {
  const edits: Partial<ResumeContactFields> = {};
  for (const { field, value } of chosen) {
    const trimmed = value.trim();
    const label = offered.get(field)!.label;
    // A proposed clear shows as an empty value; clearing a proposed value is a mistake to untick.
    if (!trimmed && next[field] !== null) throw new Error(`${label}不能为空；请取消勾选而不是清空`);
    if (trimmed.length > MAX_FIELD_CHARS) throw new Error(`${label}过长，最多 ${MAX_FIELD_CHARS} 个字符`);
    edits[field] = trimmed || null;
  }
  const normalized = normalizeResumeContact({ ...EMPTY_CONTACT, ...edits });
  const changes: ProfileChangeSet = {};
  for (const field of Object.keys(edits) as ResumeContactField[]) {
    if (normalized[field] !== current[field]) changes[field] = normalized[field];
  }
  return changes;
}

function careerChanges(current: UserProfile, next: UserProfile): ProfileChangeSet {
  const changes: Record<string, unknown> = {};
  for (const key of CAREER_KEYS) {
    const before = key === "careerTargets" ? current[key] ?? [] : current[key];
    const after = key === "careerTargets" ? next[key] ?? [] : next[key];
    if (JSON.stringify(before) !== JSON.stringify(after)) changes[key] = after;
  }
  for (const key of changedProfileExtras(current, next)) changes[key] = next[key] ?? null;
  return changes as ProfileChangeSet;
}
