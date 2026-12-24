import { refusedAnswerWords } from "../agent-task/answer-vault-rules.js";
import { assertSafePreferenceValue } from "../preference/key-registry.js";
import { clean, has } from "./profile-normalization.js";

export const PROFILE_JOB_TYPES = ["social", "campus", "internship", "part_time"] as const;
export type ProfileJobType = typeof PROFILE_JOB_TYPES[number];
export const PROFILE_WORK_MODES = ["onsite", "hybrid", "remote", "flexible"] as const;
export type ProfileWorkMode = typeof PROFILE_WORK_MODES[number];
export const PROFILE_BULLET_STYLES = ["concise", "action_first", "metric_first"] as const;
export type ProfileBulletStyle = typeof PROFILE_BULLET_STYLES[number];

/**
 * What the user looks for and how resumes are written. A profile only has the ones that are
 * set, so a profile stored before they existed is the same as one where none was filled in.
 */
export interface ProfileExtras {
  jobTypes?: ProfileJobType[];
  workMode?: ProfileWorkMode;
  /** In the user's words, such as "25-30K × 14". Never what they earn now. */
  expectedSalary?: string;
  availability?: string;
  certificates?: string[];
  languages?: string[];
  resumeBulletStyle?: ProfileBulletStyle;
  /** Words that must not appear in resume text. */
  resumeAvoidTerms?: string[];
}
/** `null` or an empty list takes the value away. */
export type ProfileExtrasChange = { [Key in keyof ProfileExtras]?: ProfileExtras[Key] | null };

export const PROFILE_EXTRA_KEYS = [
  "jobTypes", "workMode", "expectedSalary", "availability",
  "certificates", "languages", "resumeBulletStyle", "resumeAvoidTerms",
] as const satisfies readonly (keyof ProfileExtras)[];

const LIST_LIMIT = 20;
const TEXT_LIMIT = 120;
export const PROFILE_REFUSED = "个人信息里不保存证件号码、性别、生日、婚育和现在的薪资，请每次在网页上由你本人填写";

export function normalizeProfileExtras(input: object): ProfileExtrasChange {
  const record = input as Record<string, unknown>;
  const result: ProfileExtrasChange = {};
  if (has(record, "jobTypes")) result.jobTypes = choices(record.jobTypes, PROFILE_JOB_TYPES, "求职类型");
  if (has(record, "workMode")) result.workMode = choice(record.workMode, PROFILE_WORK_MODES, "工作方式");
  if (has(record, "expectedSalary")) result.expectedSalary = text(record.expectedSalary, "期望薪资");
  if (has(record, "availability")) result.availability = text(record.availability, "到岗时间");
  if (has(record, "certificates")) result.certificates = list(record.certificates, "证书");
  if (has(record, "languages")) result.languages = list(record.languages, "语言能力");
  if (has(record, "resumeBulletStyle")) {
    result.resumeBulletStyle = choice(record.resumeBulletStyle, PROFILE_BULLET_STYLES, "要点写法");
  }
  if (has(record, "resumeAvoidTerms")) result.resumeAvoidTerms = list(record.resumeAvoidTerms, "避用词");
  return result;
}

/** What is stored, without anything this version cannot read. */
export function readProfileExtras(source: object): ProfileExtras {
  const record = source as Record<string, unknown>;
  const result: ProfileExtras = {};
  for (const key of PROFILE_EXTRA_KEYS) {
    if (record[key] === undefined || record[key] === null) continue;
    try { applyProfileExtras(result, normalizeProfileExtras({ [key]: record[key] })); } catch { /* Left out. */ }
  }
  return result;
}

export function applyProfileExtras(profile: ProfileExtras, changes: ProfileExtrasChange): void {
  const target = profile as Record<string, unknown>;
  for (const key of PROFILE_EXTRA_KEYS) {
    if (!has(changes as Record<string, unknown>, key)) continue;
    const value = changes[key];
    if (value === undefined || value === null || (Array.isArray(value) && !value.length)) delete target[key];
    else target[key] = value;
  }
}

/** The keys of one profile whose value is another one in the other. */
export function changedProfileExtras(current: ProfileExtras, next: ProfileExtras): Array<keyof ProfileExtras> {
  return PROFILE_EXTRA_KEYS.filter((key) => JSON.stringify(current[key]) !== JSON.stringify(next[key]));
}

function text(value: unknown, label: string): string | null {
  if (value === null) return null;
  if (typeof value !== "string") throw new Error(`${label}必须是文字`);
  const normalized = clean(value).replace(/\s+/gu, " ");
  if ([...normalized].length > TEXT_LIMIT) throw new Error(`${label}最多 ${TEXT_LIMIT} 个字`);
  // These are filled into forms; the words to avoid are not, and may name a sensitive subject.
  if (label === "避用词") assertSafePreferenceValue(normalized);
  else if (refusedProfileWords(normalized, label === "期望薪资") !== undefined) throw new Error(PROFILE_REFUSED);
  return normalized || null;
}

export function refusedProfileWords(value: string, isPay: boolean): string | undefined {
  return refusedAnswerWords({ category: isPay ? "salary_range" : "availability", question: "", answer: value });
}

function list(value: unknown, label: string): string[] {
  if (value === null) return [];
  if (!Array.isArray(value)) throw new Error(`${label}必须是列表`);
  if (value.length > LIST_LIMIT) throw new Error(`${label}最多 ${LIST_LIMIT} 项`);
  return [...new Set(value.map((item) => text(item, label)).filter((item) => item !== null))];
}

function choice<Value extends string>(value: unknown, allowed: readonly Value[], label: string): Value | null {
  if (value === null || value === "") return null;
  if (!allowed.includes(value as Value)) throw new Error(`${label}使用了不支持的值`);
  return value as Value;
}

function choices<Value extends string>(value: unknown, allowed: readonly Value[], label: string): Value[] {
  if (value === null) return [];
  if (!Array.isArray(value)) throw new Error(`${label}必须是列表`);
  const chosen = value.map((item) => choice(item, allowed, label));
  return allowed.filter((item) => chosen.includes(item));
}
