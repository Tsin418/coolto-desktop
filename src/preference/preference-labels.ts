import type { PreferenceKeyV1 } from "./types.js";

/** What a rule and its values are called wherever the user sees them. */
export const PREFERENCE_KEY_LABELS: Record<PreferenceKeyV1, string> = {
  "resume.tone": "简历语气",
  "resume.bullet_style": "要点表达方式",
  "resume.avoid_terms": "简历避免词",
  "job_search.location_priority": "岗位地点优先级",
  "job_search.work_mode": "工作方式",
};

export const PREFERENCE_VALUE_LABELS: Record<string, string> = {
  standard: "标准",
  restrained: "克制",
  direct: "直接",
  concise: "简洁",
  action_first: "先写做了什么",
  metric_first: "先写数字成果",
  onsite: "到岗",
  hybrid: "混合办公",
  remote: "远程",
  flexible: "都可以",
};
