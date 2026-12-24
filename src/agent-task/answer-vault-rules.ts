import {
  ANSWER_TEXT_CATEGORIES, type AnswerVaultCategory,
} from "./answer-vault-types.js";
import { isUserOnlyStatement } from "../browser/user-only-statement.js";
import {
  findPayHistory, findPersonalHistoryField, normalizeSensitiveText, SENSITIVE_IDENTITY_FIELD,
} from "./sensitive-field-patterns.js";

export const ANSWER_REFUSED =
  "证件号码、性别、生日、婚育、民族、宗教、残障、健康状况和疾病、现在或过去的薪资、密码和验证码不会保存，请每次在网页上由你本人填写";

/** Asked about health; "疾病预测" as a subject of work is not. */
const HEALTH_QUESTION = /健康状况|身体状况|身体健康状况|病史|患病(?!率|风险)|患有|(?:重大|慢性|遗传|传染|精神)(?:性)?疾病|(?:有无|是否有|有没有)[^，,。；;？?]{0,6}疾病|^疾病$|疾病(?:情况|史)|\bhealth (?:condition|status|history|issue|problem)|\bmedical (?:condition|history)|\billness|\bchronic disease|\bpregnan/iu;

/** Asked for by a question, so the whole answer would be one of these. */
const VAULT_ONLY_QUESTION =
  /password|passcode|\botp\b|one.?time (?:pass)?(?:code|word)|验证码|密码(?!学)|口令|银行卡号|银行账号|bank account (?:number|no\b)|legal attestation|background check|signature/iu;

const NAMED_FACT = [
  "性别", "民族", "种族", "国籍", "宗教(?:信仰)?", "婚姻(?:状况|情况)?", "婚育(?:状况|情况)?",
  "出生(?:日期|年月)", "生日", "身份证(?:号码?)?", "护照(?:号码?)?", "证件号码?", "残疾(?:情况|证号?)?",
  "密码", "口令", "验证码", "健康状况", "身体状况", "病史",
  "\\bgender", "\\bsex", "\\bdate of birth", "\\bdob", "\\bbirth ?day", "\\bmarital status", "\\brace",
  "\\bethnicity", "\\breligion", "\\bnationality", "\\bdisability(?: status)?", "\\bveteran status",
  "\\bssn", "\\bpassport(?: number| no\\.?)?", "\\bpassword", "\\bpasscode",
].join("|");
const ETHNIC_GROUP = "汉|回|满|藏|壮|苗|彝|侗|瑶|白|傣|黎|畲|土家|蒙古|朝鲜|布依|哈尼|维吾尔|哈萨克";
/** Before and after a word that stands alone, as in "汉族，26 岁" or "| 男 |". */
const [ALONE_FROM, ALONE_TO] = ["(?:^|[\\s，,。.；;|/])", "(?=$|[\\s，,。.；;|/])"];
/** Sentences that state such a fact. A word alone does not: "残疾人志愿服务" belongs in an introduction. */
const STATED_FACT = new RegExp([
  `(?:${NAMED_FACT})\\s*(?:[:：=]|是|为|\\bis\\b)`,
  "已婚|未婚|已育|未育|离异|单身|已结婚|(?:我|本人)[^，,。；;]{0,4}怀孕",
  "(?<!帮|助)有\\s*[一二两三1-9]\\s*个(?:孩子|小孩|儿子|女儿)(?!的)",
  "我是(?:一[名位个])?(?:男|女)(?:生|性|士|孩)", `${ALONE_FROM}[男女](?:生|性)?${ALONE_TO}`,
  `(?:我是|本人是?|${ALONE_FROM})(?:${ETHNIC_GROUP})族${ALONE_TO}`,
  "(?:我|本人)(?:是|有|属于|患有?)[^，,。；;]{0,6}残[疾障](?:人士?|者)?(?!\\p{L})", "(?:持|领取)[^，,。；;]{0,6}残[疾障]人?证",
  "\\bi(?: am|'m)(?: a)? (?:male|female|married|single|divorced)\\b",
  // These also stand before a noun, as in "a veteran support program".
  "\\bi(?: am|'m)(?: an?)? (?:disabled|hispanic|latin[oax]|asian|african.american|muslim|christian|jewish" +
    "|(?:protected )?veteran)\\b(?! (?!(?:and|with|but|from)\\b))",
  "\\bi have (?:a |an )?disabilit(?:y|ies)\\b",
  "(?:我|本人)[^，,。；;]{0,6}(?:患有|确诊)", "\\bi (?:suffer from|(?:was|have been) diagnosed with)\\b",
  "(?:19|20)\\d{2}\\s*年\\s*(?:\\d{1,2}\\s*月\\s*)?(?:\\d{1,2}\\s*日\\s*)?(?:出生|生于|生人)",
  "(?<![诞产发])生于\\s*(?:19|20)\\d{2}", "\\bborn (?:in|on) ",
  "(?:目前|现在|当前)我?(?:每月|每年|一个月|一年)(?:能|可以)?(?:拿|赚|挣|到手)",
  "护照\\s*[a-z]{0,2}\\d{6,9}", "(?:密码|口令|验证码)\\s*(?=[a-z]*\\d)[a-z\\d!@#$^&*._-]{4,}(?![\\w.%-])",
  // Chinese ID numbers and US social security numbers, whatever stands before them.
  "(?<!\\d)[1-9]\\d{5}(?:19|20)\\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\\d|3[01])\\d{3}[\\dXx](?![\\dXx])",
  "(?<![\\d-])\\d{3}-\\d{2}-\\d{4}(?![\\d-])",
].join("|"), "iu");

/** An ID number is often written in groups: "1101 0119 9003 0785 15". */
const GROUPED_ID = /(?<!\d)[1-9]\d{5}(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\d{3}[\dXx](?!\d)/u;
const DIGIT_GAPS = /(?<=\d)[ -](?=[\dXx])/gu;

const PAY_QUESTION = /薪资|薪水|薪酬|年薪|月薪|工资|待遇|年包|\b(?:salary|compensation|pay|wages?)\b/iu;
/** A sum of money. A percentage is only a raise and says nothing about the pay itself. */
const SUM = "(?:\\d+(?:\\.\\d+)?(?!\\d|\\.\\d|\\s*(?:[-~–—至到]\\s*\\d+(?:\\.\\d+)?\\s*)?%)|[一二两三四五六七八九十]+\\s*(?:万|千|k))";
/** Asked about pay, a number after "目前" is today's pay, although no word says so. */
const PAY_NOW = new RegExp([
  `(?:目前|当前|现在|现有|上一?(?:份|家|个)|之前|以前|原来)(?:(?!期望|希望|预期|要求)[^\\d，,。；;]){0,8}?${SUM}`,
  `\\b(?:current(?:ly)?|now|previous(?:ly)?)\\b(?:(?!expect|hop|want|look)[^\\d,.;]){0,24}?${SUM}`,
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
  const isPay = input.category === "salary_range" || PAY_QUESTION.test(question);
  return askedFor(question) ?? HEALTH_QUESTION.exec(question)?.[0] ?? (isDeclaration(question) ? input.question.trim() : undefined) ??
    GROUPED_ID.exec(answer.replace(DIGIT_GAPS, ""))?.[0] ?? (isPay ? PAY_NOW.exec(answer)?.[0] : undefined) ?? (isText
    ? STATED_FACT.exec(answer)?.[0] ?? findPayHistory(answer)
    : askedFor(answer) ?? STATED_FACT.exec(answer)?.[0]);
}

/** "本人承诺信息真实" binds the user; "如何保证数据真实" is a question about work. */
function isDeclaration(question: string): boolean {
  return isUserOnlyStatement(question) && !/如何|怎么|怎样|什么|\b(?:how|what|why|which|describe)\b/iu.test(question);
}

function askedFor(text: string): string | undefined {
  return SENSITIVE_IDENTITY_FIELD.exec(text)?.[0] ?? findPersonalHistoryField(text) ??
    VAULT_ONLY_QUESTION.exec(text)?.[0];
}

/** Takes out ordinary words that only contain a listed one: "embrace", "disabled a feature", "密码学". */
function ordinaryWords(text: string): string {
  return normalizeSensitiveText(text)
    .replace(/_+/gu, " ")
    .replace(/(?<=[a-z])(?:race|eeo)/giu, "")
    .replace(/\bdisabl(?:e|es|ing)\b/giu, "")
    .replace(/\brace (?=conditions?\b)/giu, "")
    .replace(/商用密码|密码(?=应用|技术|算法|工程|产品)/gu, "")
    .replace(/(?:民族|宗教)(?=大学|学)|民族(?=语言)/gu, "");
}
