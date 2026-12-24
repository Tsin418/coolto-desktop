import { evaluateClickTarget, isSubmissionTarget, type ClickTargetHint } from "./browser-click-guards.js";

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
}
/** `next`: the assistant may press it. `next_by_hand`: only the user may, as it sends the form. */
export type FormStep = "next" | "next_by_hand" | "submit" | "none";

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

const NEXT = /^(?:(?:保存并|确认并)?(?:下一步|下一页|继续)(?:填写)?|(?:save (?:and|&) )?(?:next|continue|proceed)(?: (?:step|page|to .{1,40}))?|review(?: (?:my|your))?(?: application)?)$/iu;

export function formStep(buttons: readonly FormPageButton[]): FormStep {
  const nexts = buttons.filter((button) => shownTexts(button).some((text) => NEXT.test(text)));
  if (nexts.some((button) => !button.disabled && evaluateClickTarget(button).allow)) return "next";
  if (nexts.length) return "next_by_hand";
  return buttons.some(isSubmissionTarget) ? "submit" : "none";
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

/** Any page with questions may follow a page of the form, but not one to sign in or to look for jobs. */
export function mayFollow({ fields, hasPassword }: FormPageFacts): boolean {
  return fields.length > 0 && !hasPassword && !fields.some(({ name }) => SEARCHES.test(name));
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
