import { translate } from "../i18n/locale";

const PRESENT = { present: "至今" };
const EXPERIENCE_CATEGORY = {
  work: "工作", project: "项目", education: "教育", volunteer: "志愿", other: "其他",
};

/** Codes a card carries as stored, by the label they appear under. */
const CODES: Record<string, Record<string, string>> = {
  "重要性": { high: "高", medium: "中", low: "低" },
  "要求程度": { must_have: "必须", preferred: "优先", optional: "可选" },
  "分类": {
    skill: "技能", experience: "经验", education: "学历", certification: "认证",
    language: "语言", soft_skill: "软技能",
  },
  "类别": EXPERIENCE_CATEGORY,
  "开始": PRESENT,
  "结束": PRESENT,
  "来源": { text: "粘贴内容", file: "文件导入" },
  "类型": {
    phone: "电话面试", video: "视频面试", onsite: "现场面试", hr: "HR 面试",
    technical: "技术面试", case: "案例面试", other: "其他",
  },
  "规则": {
    "resume.tone": "简历语气", "resume.bullet_style": "Bullet 表达方式",
    "resume.avoid_terms": "简历避免词", "job_search.location_priority": "岗位地点优先级",
    "job_search.work_mode": "工作方式",
  },
  "作用域": { global: "全局", "resume:*": "简历", "job_search:*": "岗位搜索", "interview:*": "面试" },
  "状态": { scheduled: "已安排", completed: "已完成", canceled: "已取消" },
};

/** Labels whose values the app words itself; every other value is the user's own data. */
const WORDED_BY_APP = new Set([
  "简历版本", "适用站点", "到期时间", "关联", "允许站点", "允许动作", "提交规则", "投递数量",
  "邮箱连接", "投递范围", "分析范围", "运行条件", "来源", "保存方式", "保存范围", "类别", "时间",
]);

/** An approval card's value in plain words of the interface language; user data stays as it is. */
export function approvalFieldValue(field: { label: string; value: string }): string {
  const codes = CODES[field.label];
  if (!codes && !WORDED_BY_APP.has(field.label)) return field.value;
  // Changes read `old → new`, lists `a、b`.
  return field.value.split(" → ").map((side) =>
    side.split("、").map((part) => translate(codes?.[part] ?? part)).join(translate("、")),
  ).join(" → ");
}
