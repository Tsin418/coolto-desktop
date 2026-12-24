/** One keyword in the words of each site, and how well a job answers it. */
import { simplified } from "../jd/posting-traditional.js";
import { ROLE_WORDS } from "./role-words.js";
import { anotherKindOfProductJob, oneWord, unsaidInTitle } from "./synonyms.js";

const HAN = /\p{Script=Han}/u;
export const ONLY_IN_TEXT = 25;
const ANY_ROLE = new Set(["经理", "工程", "工程师", "专员", "主管", "总监", "助理", "实习", "实习生", "高级", "资深", "顾问",
  "manager", "engineer", "specialist", "director", "assistant", "associate", "senior", "junior", "lead", "intern", "consultant"]);

/** "AI产品经理" → "ai product manager"; undefined when a part has no English name here. */
export function englishKeyword(keyword: string): string | undefined {
  if (!HAN.test(keyword)) return keyword.trim();
  const plain = simplified(keyword).trim();
  // "服务端开发" has no entry of its own; the word it stands for has one.
  return inEnglish(plain) ?? inEnglish(oneWord(plain.toLowerCase()));
}

/** "product manager" → "产品经理"; other English words ("Java", "iOS") are used in China as they are. */
export function chineseKeyword(keyword: string): string {
  const text = keyword.trim().toLowerCase().replace(/\s+/gu, " ");
  const known = ROLE_WORDS.find(([, en]) => en === text) ?? ROLE_WORDS.find(([, en]) => en === oneWord(text));
  return known?.[0] ?? simplified(keyword.trim());
}

function inEnglish(keyword: string): string | undefined {
  const entries = [...ROLE_WORDS].sort((left, right) => right[0].length - left[0].length);
  const words: string[] = [];
  let rest = keyword.trim();
  while (rest) {
    const latin = /^[^\p{Script=Han}]+/u.exec(rest)?.[0];
    const entry = latin ? undefined : entries.find(([zh]) => rest.startsWith(zh));
    if (!latin && !entry) return undefined;
    words.push(latin?.trim().toLowerCase() ?? entry![1]);
    rest = rest.slice((latin ?? entry![0]).length);
  }
  // "前端开发工程师" is a frontend engineer, not a "frontend engineer engineer".
  return words.filter(Boolean).join(" ").replace(/\b(\w+)(?: \1)+\b/gu, "$1");
}

/** The keyword as typed and in the other language. */
export function keywordForms(keyword: string): string[] {
  const forms = [simplified(keyword.trim()), englishKeyword(keyword), chineseKeyword(keyword)];
  return [...new Set(forms.filter((form): form is string => Boolean(form)).map((form) => form.toLowerCase()))];
}

/** A role that only the text names is a colleague of this job; a skill there is part of it. */
export function namesRole(keyword: string): boolean {
  return keywordForms(keyword).some((form) =>
    /(?:manager|engineer|developer|designer|analyst|scientist|researcher|recruiter|accountant|consultant|director|operations|sales|marketing)$/u.test(form));
}

/**
 * 0–100: the whole keyword in the name of the job, then its words in the name, then in the text.
 * Zero means that the job says nothing about it.
 */
export function keywordScore(keyword: string, title: string, text: string): number {
  const forms = [...new Set(keywordForms(keyword).map(oneWord))];
  if (!forms.length) return 50;
  const [name, body] = [title, text].map((part) => oneWord(simplified(part.toLowerCase()))) as [string, string];
  const best = Math.max(...forms.map((form) => score(form, name + unsaidInTitle(name), body)));
  return anotherKindOfProductJob(simplified(keyword.trim().toLowerCase()), name) ? Math.min(best, 55) : best;
}

function score(form: string, title: string, text: string): number {
  if (has(title, form)) return 100;
  const parts = partsOf(form);
  const named = parts.filter((part) => has(title, part));
  // "财务经理" shares with "产品经理" only what half of all titles have.
  const inTitle = named.every((part) => ANY_ROLE.has(part)) && !parts.every((part) => ANY_ROLE.has(part)) ? 0 : named.length / parts.length;
  if (inTitle === 1) return 90;
  const inText = has(text, form);
  if (inTitle > 0) return (inText ? 35 : 20) + Math.round(inTitle * 40);
  return inText ? ONLY_IN_TEXT : 0;
}

/** Words, and pairs of characters of a Chinese phrase: "产品经理" is 产品 and 经理. */
function partsOf(form: string): string[] {
  const parts = form.split(/[\s,，、/|+]+/u).filter(Boolean).flatMap((word) => {
    const pieces = word.match(/\p{Script=Han}+|[^\p{Script=Han}]+/gu) ?? [];
    return pieces.flatMap((piece) => HAN.test(piece) && piece.length > 3 ? piece.match(/工程师|设计师|分析师|实习生|.{1,2}/gu)! : [piece]);
  });
  return parts.length ? [...new Set(parts)] : [form];
}

/** Latin words match whole words: "ai" is not in "email", but "engineer" is in "engineers". */
function has(text: string, part: string): boolean {
  if (HAN.test(part)) return text.replace(/\s+/gu, "").includes(part.replace(/\s+/gu, ""));
  for (let at = text.indexOf(part); at >= 0; at = text.indexOf(part, at + 1)) {
    const rest = text.slice(at + part.length);
    if (!/[a-z0-9]/u.test(text[at - 1] ?? "") && /^(?:s|es)?(?![a-z0-9])/u.test(rest)) return true;
  }
  return false;
}
