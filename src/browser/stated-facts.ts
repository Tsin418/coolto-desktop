import { readableText } from "./plain-words.js";

/**
 * A text that states what only the user tells: "性别：女", "目前月薪 25K". Words such as "按性别为用户分群"
 * belong to a description of work, so a fact counts only as a list of facts writes it or in the first person.
 */
const FROM = "(?:^|[\\s，,。.；;（(|/、])";
const FACT = "(?:性别|民族|国籍|宗教信仰|婚姻状况|婚育状况|出生(?:日期|年月)|生日|身份证号?码?|护照号?码?|政治面貌|健康状况|(?:登录)?密码|gender|sex|date of birth|dob|marital status|ethnicity|religion|nationality|password)";
const PAY = "(?:月薪|年薪|薪资|薪水|工资|薪酬|年包|收入|salary|compensation|pay|base)";
const STATED = new RegExp([
  `${FROM}${FACT}\\s*[:：]\\s*[^\\s，,。；;]`,
  "(?:我|本人)(?:是|为)?(?:一[名位个])?(?:男|女)(?:生|性|士|孩)", `^(?:男|女)[，,、| ]`, `${FROM}(?:已婚|未婚|离异)(?:已育|未育)?(?=$|[\\s，,。.；;|/、])`,
  "(?:我|本人)[^，,。；;]{0,6}(?:怀孕|患有|残疾)", "\\bi(?: am|'m)(?: an?)? (?:male|female|married|single|divorced|pregnant|disabled)\\b", "\\bmy (?:date of birth|birthday|ssn|password)\\b",
  `(?:我|本人)?(?:目前|当前|现在|现|上一?(?:份|家)(?:工作|公司)?)的?(?:税前|税后|基本|固定|综合|总)*${PAY}(?:是|为|约|大概|在|有|[:：])*\\s*\\d`,
  `\\b(?:my )?(?:current|present|last|previous) ${PAY}(?: is| was|:)? ?(?:about |around )?[$€£¥]?\\d`, "\\bi (?:currently |now )?(?:earn|make) [$€£¥]?\\d",
].join("|"), "iu");

/** The words that state such a fact, else "". */
export function personalFactIn(value: string): string {
  return STATED.exec(readableText(value))?.[0].trim().slice(0, 40) ?? "";
}
