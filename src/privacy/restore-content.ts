import { importedData, isPlainRecord, plainList, timestampText, type PlainRecord } from "./restore-data.js";

/** Everything an export body holds, sorted by where it goes. Nothing here is validated per record yet. */
export interface RestoreContent {
  /** Business records by their export kind ("experience", "jd", "application_status_event", ...). */
  business: ReadonlyMap<string, readonly PlainRecord[]>;
  drafts: readonly unknown[];
  conversations: readonly unknown[];
  materials: readonly unknown[];
  deliveryFiles: readonly unknown[];
  answers: readonly unknown[];
  applyDrafts: readonly unknown[];
  followedCompanies: readonly unknown[];
  jobSearch: readonly unknown[];
  mutedInterviews: readonly unknown[];
  /** Earlier texts by experience, oldest first. */
  experienceHistory: readonly unknown[];
}

const MAX_RECORDS = 200_000;

export function readRestoreContent(body: Buffer): RestoreContent {
  return restoreContent(JSON.parse(body.toString("utf8")) as unknown);
}

function restoreContent(value: unknown): RestoreContent {
  const root = importedData(value);
  if (!isPlainRecord(root)) throw new Error("导出内容无效");
  const cloud = isPlainRecord(root.cloud) ? root.cloud : {};
  const local = isPlainRecord(root.local) ? root.local : {};
  const business = new Map<string, PlainRecord[]>();
  const entries = plainList(cloud.entries);
  const lists = [local.drafts, local.conversations, local.materials, local.deliveryFiles, local.answers,
    local.experienceHistory, local.applyDrafts, local.followedCompanies,
    local.jobSearch, local.mutedInterviews].map(plainList);
  if (lists.reduce((total, list) => total + list.length, entries.length) > MAX_RECORDS) {
    throw new Error("导出内容的记录数超出限制");
  }
  for (const entry of entries) {
    if (!isPlainRecord(entry) || typeof entry.kind !== "string") continue;
    const values = business.get(entry.kind) ?? [];
    // An unreadable value still counts as one record that could not be restored.
    values.push(isPlainRecord(entry.value) ? entry.value : {});
    business.set(entry.kind, values);
  }
  const [drafts, conversations, materials, deliveryFiles, answers, experienceHistory, applyDrafts, followedCompanies,
    jobSearch, mutedInterviews] = lists as [
    unknown[], unknown[], unknown[], unknown[], unknown[], unknown[], unknown[], unknown[], unknown[], unknown[],
  ];
  return {
    business, drafts, conversations, materials, deliveryFiles, answers, experienceHistory, applyDrafts, followedCompanies,
    jobSearch, mutedInterviews,
  };
}

/** The material library once wrote backups of its own, without a password. They still restore. */
export function readMaterialBackup(text: string): { exportedAt: string; content: RestoreContent } | undefined {
  if (!text.includes('"material.export"')) return undefined;
  let value: unknown;
  try { value = JSON.parse(text); } catch { return undefined; }
  if (!isPlainRecord(value) || value.schema !== "material.export" || !Array.isArray(value.records)) return undefined;
  return {
    exportedAt: timestampText(value.exportedAt),
    content: restoreContent({ local: { materials: value.records } }),
  };
}
