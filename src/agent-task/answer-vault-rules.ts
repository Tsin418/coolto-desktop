import {
  ANSWER_TEXT_CATEGORIES, type AnswerVaultCategory,
} from "./answer-vault-types.js";
import {
  findPayHistory, findPersonalHistoryField, normalizeSensitiveText, SENSITIVE_IDENTITY_FIELD,
} from "./sensitive-field-patterns.js";

export const ANSWER_REFUSED =
  "证件号码、性别、生日、婚育、民族、宗教、残障、现在或过去的薪资、密码和验证码不会保存，请每次在网页上由你本人填写";

/** Asked for by a question, so the whole answer would be one of these. */
const VAULT_ONLY_QUESTION =
  /password|passcode|\botp\b|one.?time (?:pass)?(?:code|word)|验证码|密码(?!学)|口令|legal attestation|background check|signature/iu;

const NAMED_FACT = [
  "性别", "民族", "种族", "国籍", "宗教(?:信仰)?", "婚姻(?:状况|情况)?", "婚育(?:状况|情况)?",
  "出生(?:日期|年月)", "生日", "身份证(?:号码?)?", "护照(?:号码?)?", "证件号码?", "残疾(?:情况|证号?)?",
  "密码", "口令", "验证码",
  "\\bgender", "\\bsex", "\\bdate of birth", "\\bdob", "\\bbirth ?day", "\\bmarital status", "\\brace",
  "\\bethnicity", "\\breligion", "\\bnationality", "\\bdisability(?: status)?", "\\bveteran status",
  "\\bssn", "\\bpassport(?: number| no\\.?)?", "\\bpassword", "\\bpasscode",
].join("|");
/** Sentences that state such a fact. A word alone does not: "残疾人志愿服务" belongs in an introduction. */
const STATED_FACT = new RegExp([
  `(?:${NAMED_FACT})\\s*(?:[:：=]|是|为|\\bis\\b)`,
  "已婚|未婚|已育|未育|离异|单身",
  "我是(?:一[名位个])?(?:男|女)(?:生|性|士|孩)", "\\bi(?: am|'m)(?: a)? (?:male|female|married|single|divorced)\\b",
  "(?:19|20)\\d{2}\\s*年\\s*(?:\\d{1,2}\\s*月\\s*)?(?:\\d{1,2}\\s*日\\s*)?(?:出生|生于|生人)",
  "\\bborn (?:in|on) ",
  // Chinese ID numbers and US social security numbers, whatever stands before them.
  "(?<!\\d)[1-9]\\d{5}(?:19|20)\\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\\d|3[01])\\d{3}[\\dXx](?![\\dXx])",
  "(?<![\\d-])\\d{3}-\\d{2}-\\d{4}(?![\\d-])",
].join("|"), "iu");

/** Under "期望薪资" a number after "目前" is today's pay, although no word says so. */
const PAY_NOW = new RegExp([
  "(?:目前|当前|现在|现有|上一?(?:份|家|个)|之前|以前|原来)(?:(?!期望|希望|预期|要求)[^\\d，,。；;]){0,8}\\d",
  "\\b(?:current(?:ly)?|now|previous(?:ly)?)\\b(?:(?!expect|hop|want|look)[^\\d,.;]){0,24}\\d",
].join("|"), "iu");

/**
 * The words that keep an answer from being stored, or undefined when it may be. The user fills
 * these fields in on the page each time, so neither the app nor the model holds them.
 */
export function refusedAnswerWords(input: {
  category: AnswerVaultCategory; question: string; answer: string;
}): string | undefined {
  const question = ordinaryWords(input.question);
  const answer = ordinaryWords(input.answer);
  const isText = (ANSWER_TEXT_CATEGORIES as readonly string[]).includes(input.category);
  return askedFor(question) ?? (input.category === "salary_range" ? PAY_NOW.exec(answer)?.[0] : undefined) ?? (isText
    ? STATED_FACT.exec(answer)?.[0] ?? findPayHistory(answer)
    : askedFor(answer) ?? STATED_FACT.exec(answer)?.[0]);
}

function askedFor(text: string): string | undefined {
  return SENSITIVE_IDENTITY_FIELD.exec(text)?.[0] ?? findPersonalHistoryField(text) ??
    VAULT_ONLY_QUESTION.exec(text)?.[0];
}

/** Takes out ordinary words that only contain a listed one: "embrace", "disabled a feature". */
function ordinaryWords(text: string): string {
  return normalizeSensitiveText(text)
    .replace(/_+/gu, " ")
    .replace(/(?<=[a-z])(?:race|eeo)/giu, "")
    .replace(/\bdisabl(?:e|es|ing)\b/giu, "")
    .replace(/(?:民族|宗教)(?=大学|学)/gu, "");
}
