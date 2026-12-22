import {
  boundedText, isPlainRecord, plainList, plainRecord, recordId, timestampText, webLink, type PlainRecord,
} from "../privacy/restore-data.js";
import { JD_SOURCE_KINDS } from "./source.js";
import type { JdProposal, JdProposalRequirement } from "./types.js";

const IMPORTANCE = ["low", "medium", "high"] as const;
const V2_IMPORTANCE = ["must_have", "preferred", "optional"] as const;
const V2_CATEGORY = ["qualification", "responsibility", "technology", "domain", "soft_skill"] as const;

/** Undecided jobs as stored with a conversation or in a backup. An unreadable one is left out. */
export function readUndecidedJobs(value: unknown): JdProposal[] {
  return Array.isArray(value) ? plainList(value).flatMap((item) => {
    try { return [job(plainRecord(item, "待确认岗位"))]; } catch { return []; }
  }) : [];
}

function job(item: PlainRecord): JdProposal {
  const duplicate = isPlainRecord(item.duplicate) ? {
    jdId: recordId(item.duplicate.jdId), title: boundedText(item.duplicate.title, "岗位名称", 2_000),
    company: optional(item.duplicate.company),
    reason: oneOf(item.duplicate.reason, ["same_text", "same_url", "same_title_company"] as const),
  } : null;
  if (!Array.isArray(item.requirements)) throw new Error("岗位要求无效");
  return {
    id: recordId(item.id), rawText: boundedText(item.rawText, "岗位原文", 50_000),
    title: boundedText(item.title, "岗位名称", 2_000),
    company: optional(item.company), targetRole: optional(item.targetRole), location: optional(item.location),
    sourceKind: oneOf(item.sourceKind, JD_SOURCE_KINDS), sourceUrl: webLink(item.sourceUrl),
    requirements: item.requirements.filter(isPlainRecord).map(requirement),
    duplicateStatus: !duplicate ? "none" : duplicate.reason === "same_text" ? "exact" : "similar",
    duplicate, createdAt: timestampText(item.createdAt),
  };
}

function requirement(item: PlainRecord): JdProposalRequirement {
  return {
    clientId: boundedText(item.clientId, "岗位要求", 200), text: boundedText(item.text, "岗位要求", 10_000),
    category: boundedText(item.category, "岗位要求", 200), importance: oneOf(item.importance, IMPORTANCE),
    keywords: plainList(item.keywords).filter((word): word is string => typeof word === "string"),
    v2Importance: item.v2Importance == null ? null : oneOf(item.v2Importance, V2_IMPORTANCE),
    v2Category: item.v2Category == null ? null : oneOf(item.v2Category, V2_CATEGORY),
  };
}

function optional(value: unknown): string | null {
  return value == null ? null : boundedText(value, "岗位信息", 2_000, false);
}

function oneOf<T extends string>(value: unknown, values: readonly T[]): T {
  const known = values.find((item) => item === value);
  if (!known) throw new Error("待确认岗位内容无效");
  return known;
}
