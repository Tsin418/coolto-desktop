import { PREFERENCE_KEY_LABELS, PREFERENCE_VALUE_LABELS } from "../../../../preference/preference-labels";
import { DELIVERY_METHOD_LABELS } from "../../../../tracker/delivery-method";
import { appLocale, localeCode, translate } from "../i18n/locale";
import { ownTimeValue } from "./own-time-value";
import { COMPOSED } from "./approval-composed-value";

export { approvalItemTitle } from "./approval-composed-value";

const APPLICATION_STATUS = {
  applied: "已投递", screening: "筛选沟通", interviewing: "面试", offer: "Offer", rejected: "已拒绝", no_response: "无回应",
};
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
    language: "语言", soft_skill: "软技能", responsibility: "职责", qualification: "任职资格",
    technology: "技术", domain: "业务领域", other: "其他",
  },
  "类别": EXPERIENCE_CATEGORY,
  "开始": PRESENT,
  "结束": PRESENT,
  "来源": { text: "粘贴内容", file: "文件导入" },
  "类型": {
    phone: "电话面试", video: "视频面试", onsite: "现场面试", hr: "HR 面试",
    technical: "技术面试", case: "案例面试", group: "群面", ai: "AI 面试", assessment: "笔试/测评", other: "其他",
  },
  "规则": PREFERENCE_KEY_LABELS,
  "偏好": PREFERENCE_VALUE_LABELS,
  "作用域": { global: "全局", "resume:*": "简历", "job_search:*": "岗位搜索", "interview:*": "面试",
    "resume:target": "只用于主要求职目标", "job_search:target": "只用于主要求职目标" },
  "投递状态": APPLICATION_STATUS,
  "投递方式": DELIVERY_METHOD_LABELS,
  "状态": { scheduled: "已安排", completed: "已完成", canceled: "已取消" },
};

/** Labels whose values the app words itself; every other value is the user's own data. */
const WORDED_BY_APP = new Set([
  "简历版本", "适用站点", "到期时间", "关联", "允许站点", "允许动作", "提交规则", "投递数量",
  "邮箱连接", "投递范围", "分析范围", "运行条件", "来源", "文字", "原件", "未达标原因", "保存方式", "保存范围", "类别", "时间",
]);

/** Labels whose value is a count; English needs no measure word after the number. */
const COUNTS = new Set(["要求数量", "待处理经历", "待写入", "疑似重复", "待确认内容", "待更新经历", "待更新字段"]);

/** A moment as the host stores it. The user reads the time of this computer. */
const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/u;

/** An approval card's value in plain words of the interface language; user data stays as it is. */
export function approvalFieldValue(field: { label: string; value: string }): string {
  if (INSTANT.test(field.value)) {
    return new Date(field.value).toLocaleString(localeCode(), { dateStyle: "medium", timeStyle: "short", hourCycle: "h23" });
  }
  if (COUNTS.has(field.label) && appLocale.value !== "zh-CN") return field.value.replace(/ [条项]$/u, "");
  if (field.label === "你的时间" || field.label === "截止（你的时间）") return ownTimeValue(field.value);
  const composed = COMPOSED[field.label];
  if (composed) return composed(field.value);
  const codes = CODES[field.label];
  if (!codes && !WORDED_BY_APP.has(field.label)) return field.value;
  // Changes read `old → new`, lists `a、b`.
  return field.value.split(" → ").map((side) =>
    side.split("、").map((part) => translate(codes?.[part] ?? part)).join(translate("、")),
  ).join(" → ");
}
