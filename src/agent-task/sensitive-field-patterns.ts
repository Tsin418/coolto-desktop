import { readableText } from "../browser/plain-words.js";

/**
 * EEO / protected-class, government-ID and criminal-history question terms.
 * Answer Vault never stores these. Text is made readable first so full-width forms
 * (e.g. "ＳＳＮ"), traditional characters and hidden marks cannot slip past. Recruiting-page
 * recognition keeps its own, narrower takeover list on purpose: widening it
 * (e.g. 出生日期) changes when managed apply hands a page back to the user.
 */
const SENSITIVE_IDENTITY_TERMS = [
  // EEO and protected characteristics
  "eeo", "equal employment", "gender", "sexual orientation", "race", "ethnic",
  "hispanic", "latin[oax]\\b", "religion", "disab", "veteran", "date of birth",
  "\\bdob\\b", "marital status",
  // Government identifiers
  "social security", "\\bssn\\b", "passport",
  // Criminal history (not bare "criminal": job titles such as "Criminal Justice Analyst")
  "criminal (?:record|conviction|histor|background|offen)", "convict", "felon",
  // Chinese equivalents ("证件照" is an ordinary headshot upload, so only ID numbers/types)
  "国籍", "民族", "种族", "宗教", "性别", "残疾", "残障", "退伍", "退役军人", "婚姻",
  "出生日期", "身份证", "身份信息", "证件(?:号|类型|编号)", "护照", "犯罪", "刑事处罚",
];

export const SENSITIVE_IDENTITY_FIELD = new RegExp(
  SENSITIVE_IDENTITY_TERMS.join("|"), "iu",
);

const PAY = "(?:salary|compensation|ctc|wages?|income|earnings|remuneration|pay)";
const PAY_ZH = "(?:薪资|薪水|薪酬|年薪|月薪|工资|年收入|月收入|收入|待遇|年包)";
/** Other wordings of the same facts, plus what the user earned so far (not what they expect). */
const PERSONAL_HISTORY_TERMS = [
  // Date of birth
  "\\bbirth", "出生", "生日",
  // Gender, ethnicity
  "\\bsex\\b", "\\bsexual", "pronouns?\\b", "nationality", "national origin", "aboriginal", "indigenous",
  "族裔", "婚育", "婚否",
  // Identity numbers ("Job ID number" and the like are not identity numbers)
  "national (?:id|identi|insurance)", "identity (?:card|document|number)", "social insurance",
  "(?<!\\b(?:job|requisition|posting|reference|employee|student) )\\bid (?:number|no\\b|card)",
  "identification number", "driver'?s? licen[cs]e (?:number|no\\b)", "tax(?:payer)? id", "aadhaar",
  "\\bnric\\b", "驾驶?证号", "身份号码", "通行证号", "社保号", "社会保障号",
];
const PAY_HISTORY_TERMS = [
  `\\b${PAY} history`,
  "\\b(?:current|present|previous|prior|past|last|latest|former|most recent) (?:drawn |annual |yearly |monthly " +
    `|base |total |gross |net |fixed )*${PAY}\\b(?! (?:\\w+ )?(?:expect|require))`,
  "\\b(?:do|did) you (?:currently )?(?:earn|make)\\b",
  "(?:当前|目前|(?<![实兑])现在?|历史|过往|过去|以往|此前|原|离职前|(?:上|最近|最后)一?(?:份|个|家)(?:工作|公司|单位)?)的?" +
    `(?:税前|税后|基本|固定|月均|年度|综合|总)*${PAY_ZH}`,
  `${PAY_ZH}(?:历史|流水|证明)`,
];

const PAY_HISTORY = new RegExp(PAY_HISTORY_TERMS.join("|"), "iu");
const PERSONAL_HISTORY_FIELD = new RegExp([...PERSONAL_HISTORY_TERMS, ...PAY_HISTORY_TERMS].join("|"), "iu");

export function normalizeSensitiveText(text: string): string {
  return readableText(text);
}

export function matchesSensitiveIdentityField(text: string): boolean {
  return SENSITIVE_IDENTITY_FIELD.test(normalizeSensitiveText(text));
}

/** Date of birth, identity number or salary history, however the question is worded. */
export function matchesPersonalHistoryField(text: string): boolean {
  return findPersonalHistoryField(text) !== undefined;
}

/** The words of the text that ask for one, for a message that says what is in the way. */
export function findPersonalHistoryField(text: string): string | undefined {
  return PERSONAL_HISTORY_FIELD.exec(normalizeSensitiveText(text))?.[0];
}

export function findPayHistory(text: string): string | undefined {
  return PAY_HISTORY.exec(normalizeSensitiveText(text))?.[0];
}
