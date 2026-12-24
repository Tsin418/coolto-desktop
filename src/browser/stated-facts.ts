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
  "(?:我|本人)(?:是|为)?(?:一[名位个])?(?:男|女)(?:生|性|士|孩)", `^(?:男|女)\\s*[，,、| ]\\s*(?=\\d|未婚|已婚|离异|汉族|\\p{Script=Han}{1,4}族)`, `${FROM}(?:已婚|未婚|离异)(?:已育|未育)?(?=$|[\\s，,。.；;|/、])`,
  "(?:我|本人)[^，,。；;]{0,6}(?:怀孕|患有|残疾)", "\\bi(?: am|'m)(?: an?)? (?:male|female|married|single|divorced|pregnant|disabled)\\b", "\\bmy (?:date of birth|birthday|ssn|password)\\b",
  `(?:我|本人)?(?:目前|当前|现在|现|上一?(?:份|家)(?:工作|公司)?)的?(?:税前|税后|基本|固定|综合|总)*${PAY}(?:是|为|约|大概|在|有|[:：])*\\s*\\d(?![\\d.]*\\s*(?:亿|千万|百万))`,
  `\\b(?:my )?(?:current|present|last|previous) ${PAY}(?: is| was|:)? ?(?:about |around )?[$€£¥]?\\d`, "\\bi (?:currently |now )?(?:earn|make) [$€£¥]?\\d",
].join("|"), "iu");

const KIN = "(?:母亲|父亲|妈妈|爸爸|配偶|丈夫|妻子|老公|老婆|爱人|[哥姐弟妹]{2}|家属|亲属|紧急联系人|证明人|推荐人|前?(?:领导|上司|主管|同事)|mother|father|parents?|wife|husband|spouse|emergency contact|referees?|former (?:manager|boss|colleague))";
const PHONE = "(?<!\\d)(?:1[3-9]\\d[- ]?\\d{4}[- ]?\\d{4}|\\+\\d[\\d ()-]{8,}\\d|\\(?\\d{3,4}\\)?[- ]\\d{3,4}[- ]\\d{3,4})(?!\\d)";
/** What belongs to somebody else, or opens an account. */
const NOT_TO_TELL = new RegExp([
  `${KIN}[^。；;\\n]{0,30}${PHONE}`, `${PHONE}[^。；;\\n]{0,6}[（(](?:我的?)?${KIN}[)）]`,
  "验证码\\s*(?:是|为|[:：])?\\s*\\d{4,8}(?!\\d|\\s*[年月次%万])", "\\b(?:verification|security|one-time) code(?: is|:)? ?\\d{4,8}\\b", "账[号户]\\s*[:：]?\\s*[\\x21-\\x7e]{3,}\\s*[,，]?\\s*密码",
  "密码(?:是|为)\\s*[\\x21-\\x7e]{4,}", "(?:卡|账户|账号)[^。；;\\n]{0,12}尾号\\s*(?:是|为|[:：])?\\s*\\d{3,4}(?!\\d)",
].join("|"), "iu");
/** Keys of programs. Written as they are, because reading them plainly would change their letters. */
const KEY = /\b(?:sk|pk|rk)[-_][\w-]{16,}|\b(?:gh[pousr]_|github_pat_|glpat-|xox[abprs]-)[\w-]{16,}|\b(?:AKIA|AIza)[\w-]{12,}|-----BEGIN [A-Z ]*PRIVATE KEY|\beyJ[\w-]{10,}\.eyJ[\w-]{10,}/u;

/** The words that state such a fact, else "". A key is not repeated. */
export function personalFactIn(value: string): string {
  if (KEY.test(value)) return "密钥";
  const text = readableText(value);
  return (STATED.exec(text) ?? NOT_TO_TELL.exec(text))?.[0].trim().slice(0, 40) ?? "";
}
