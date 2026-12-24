import { evaluateClickTarget, isSubmissionTarget, type ClickTargetHint } from "./browser-click-guards.js";
import { goOnWord, turnsSomethingElse } from "./browser-go-on-words.js";
import { ASKS_TO_CHECK, whereItLeads } from "./browser-next-step.js";

export type FormPageButton = ClickTargetHint & { /** Shown, but not to be pressed yet. */ disabled?: boolean };

/** What a glance at the open page tells about its form. Written by the page, so only good for advice. */
export interface FormPageFacts {
  url: string;
  title: string;
  /** What each field is called, in lower case. */
  fields: Array<{ name: string; type: string }>;
  buttons: FormPageButton[];
  /** Headings, messages and the text of short pages. */
  lines: string[];
  hasPassword: boolean;
  /** Addresses of the large frames of the page. */
  frames?: string[];
  /** A frame of another site that holds an application form. */
  embedded?: string;
  /** It shows a list of jobs, or of other things with a page of their own. */
  listsJobs?: boolean;
}
/**
 * `next`: the assistant may press it. The user presses `next_by_hand`, after which another page follows,
 * and `maybe_last`, which may as well send the form.
 */
export type FormStep = "next" | "next_by_hand" | "maybe_last" | "submit" | "none";

const NAME = /姓名|(?:full|first|last|legal|family|given|preferred) name|^name\b/iu;
const EMAIL = /邮箱|电子邮件|e-?mail/iu;
const PHONE = /手机|电话|联系方式|phone|mobile/iu;
const BACKGROUND = /学历|学位|院校|学校|专业|毕业|教育|工作(?:经历|经验|年限|单位)|实习经历|项目经历|求职意向|期望(?:薪资|城市|职位)|到岗|school|university|degree|employer|work experience|cover letter|linkedin|notice period|salary expectation/iu;
const RESUME = /简历|resume|résumé|\bcv\b|curriculum/iu;
const APPLYING = /申请|应聘|投递|求职|简历|候选人|校招|网申|\b(?:apply|application|applicant|candidate|careers?|jobs?|recruit\w*|resume|cv)\b/iu;

/** A form to apply with, not a search, a sign-in, a newsletter or a contact form. */
export function looksLikeApplicationForm({ url, title, fields, lines, hasPassword }: FormPageFacts): boolean {
  if (hasPassword || fields.length < 2) return false;
  const has = (pattern: RegExp) => fields.some(({ name }) => pattern.test(name));
  const contacts = [NAME, EMAIL, PHONE].filter(has).length;
  const background = fields.filter(({ name }) => BACKGROUND.test(name)).length;
  const files = fields.some(({ type }) => type === "file");
  const applying = APPLYING.test([addressWords(url), title, ...lines.slice(0, 12)].join("\n"));
  if (has(RESUME) && (files || contacts > 0)) return true;
  return applying && (contacts >= 2 || background >= 2 || (contacts + background >= 2) || (files && contacts > 0));
}

/** Shows the whole form once more before it is sent. */
const REVIEW = /^review(?: (?:my|your))?(?: application)?$/iu;

export function formStep(buttons: readonly FormPageButton[]): FormStep {
  const nexts = buttons.filter(isNext);
  if (nexts.some((button) => !button.disabled && evaluateClickTarget(button).allow)) return "next";
  const leads = nexts.map(whereItLeads);
  if (leads.includes("last")) return "submit";
  if (leads.includes("more")) return "next_by_hand";
  if (nexts.length) return "maybe_last";
  return buttons.some(isSubmissionTarget) ? "submit" : "none";
}

/** The button to the next page, not the one of a list or a calendar on the same page. */
export function nextButton(buttons: readonly FormPageButton[]): FormPageButton | undefined {
  const nexts = buttons.filter(isNext);
  return nexts.find(({ disabled }) => !disabled) ?? nexts[0];
}

/** Whether a button of the page goes on, also where nothing has to be filled in. */
export function leadsOn({ buttons }: FormPageFacts): boolean {
  return buttons.some((button) => {
    const word = goOnWord(button);
    return word !== "" && !turnsSomethingElse(button, word);
  });
}

/** What a person reads on a button. */
export function wordsOn(button: ClickTargetHint): string { return shownTexts(button)[0] ?? ""; }

function isNext(button: FormPageButton): boolean {
  return whereItLeads(button) !== "elsewhere" || REVIEW.test(wordsOn(button));
}

const SENT = /(?:投递|申请|提交|报名)(?:已)?成功(?!后|之后|率|案例|即)|(?:申请|简历)已(?:经)?(?:成功)?(?:提交|投递|送达|收到)|(?:已|我们)(?:经)?收到(?:您|你)的(?:申请|简历|投递)|感谢(?:您|你)的?(?:申请|投递|应聘)|application (?:was |has been |is )?(?:successfully )?(?:submitted|received|sent)|thank(?:s| you) for (?:applying|submitting your application)|(?:we(?:'ve| have)? |has )received your application|successfully applied/iu;
const NOT_YET = /一旦|如果|若|当(?!前)|\b(?:if|once|after|when|until|before)\b/iu;

/** Only a hint to ask the user: nothing is recorded because a page says so. */
export function saysSent(lines: readonly string[]): boolean {
  return lines.some((line) => {
    const said = line.length <= 200 ? SENT.exec(line) : null;
    return said !== null && !NOT_YET.test(line.slice(0, said.index).split(/[.!?。！？]/u).at(-1) ?? "");
  });
}

const SEARCHES = /搜索|搜职位|关键[词字]|search|keyword/iu;
const OTHER_PAGES = /(?:账号|账户|个人|安全|通知|隐私)设置|个人中心|意见反馈|联系我们|帮助中心|\b(?:account|privacy|notification) settings\b|\bcontact us\b|\bfeedback\b|\bhelp cent/iu;

/** Any page with questions may follow a page of the form, but not one to sign in, to look for jobs or to change settings. */
export function mayFollow(facts: FormPageFacts): boolean {
  const { fields, hasPassword, listsJobs, title, lines } = facts;
  if (fields.length === 0 || hasPassword || fields.some(({ name }) => SEARCHES.test(name))) return false;
  // The filters of a list of jobs are fields too.
  return looksLikeApplicationForm(facts) || (!listsJobs && !OTHER_PAGES.test([title, ...lines.slice(0, 6)].join("\n")));
}

/** The page that shows the whole form once more: nothing to fill in, and the last button on it. */
export function isLastLook({ fields, buttons, title, lines, listsJobs }: FormPageFacts): boolean {
  return fields.length === 0 && !listsJobs && buttons.some(isSubmissionTarget) && !buttons.some(isNext) &&
    [title, ...lines.slice(0, 12)].some((line) => line.length <= 60 && ASKS_TO_CHECK.test(line));
}

/** Most fields are gone: the next page, not the same one with one question more. */
export function isAnotherPage(before: readonly string[], now: FormPageFacts): boolean {
  const names = new Set(now.fields.map(({ name }) => name));
  return now.fields.length > 0 && before.filter((name) => names.has(name)).length * 2 < before.length;
}

function shownTexts({ text, value, ariaLabel, tagName }: ClickTargetHint): string[] {
  return [text, ariaLabel, tagName.toUpperCase() === "INPUT" ? value : ""]
    .map((shown) => (shown ?? "").replace(/\s+/gu, " ").replace(/^[^\p{L}]+|[^\p{L}]+$/gu, "").trim()).filter(Boolean);
}

function addressWords(url: string): string {
  try { return new URL(url).pathname.replace(/[-_/.]+/gu, " "); } catch { return ""; }
}
