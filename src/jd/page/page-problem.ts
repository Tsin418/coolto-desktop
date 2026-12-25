/** Why a page shows no job, in words that say what happened and what the user can do instead. */
import { PAGE_TOO_LARGE } from "../../net/fetch-public-https-text.js";
import type { HtmlPage } from "../../net/html-page.js";

export const JOB_PAGE_PROBLEMS = {
  captcha: "网站要求先通过人机验证，这里读不到岗位。请在内置浏览器打开并完成验证，或直接粘贴正文",
  login: "这个页面要登录后才能看。请在内置浏览器登录后打开，或直接粘贴正文",
  script: "这个页面的内容要在浏览器里才会显示，这里读不到。请在内置浏览器打开，或直接粘贴正文",
  closed: "页面显示这个岗位已关闭或下线，没有岗位描述了。如果你有描述，可以直接粘贴正文",
  size: PAGE_TOO_LARGE,
  none: "没有在这个页面上认出岗位。请核对链接，或直接粘贴正文",
} as const;
export type JobPageProblem = keyof typeof JOB_PAGE_PROBLEMS;

export const CLOSED_BUT_READABLE = "页面显示这个岗位已关闭或下线，请先确认是否还能投递";
export const LEADS_TO_LIST = "链接打开的是职位列表，原来的岗位可能已下线。请选择一个岗位，或直接粘贴正文";
export const DESCRIBES_SEVERAL = "这个页面写了多个岗位，请分别保存";
export const IS_A_LIST = "这个页面有多个岗位。请选择要保存的，或直接粘贴正文";
export const IS_A_LONG_LIST = "这个页面的岗位很多，这里只列出前面的一部分。请选择要保存的；没有想要的，就粘贴那个岗位自己的链接";

/** The page was read but shows no job. `page` keeps its text for uses other than saving a job. */
export class NoJobOnPageError extends Error {
  public constructor(public readonly problem: JobPageProblem, public readonly page: { url: string; title: string; text: string }) {
    super(JOB_PAGE_PROBLEMS[problem]);
  }
}

/** The page wants a sign-in, a check or a real browser: only the user can open it. */
export function needsAPerson(error: unknown): boolean {
  return error instanceof Error && error.message.includes("内置浏览器");
}

const CAPTCHA = /安全验证|人机验证|滑动验证|拖动滑块|(?:完成|通过|点击.{0,4})验证|访问(?:过于频繁|存在异常|异常)|异常访问|just a moment|checking (?:if the site connection|your browser)|verif(?:y|ying) (?:that )?you(?:'re| are) (?:a )?human|are you a robot|unusual traffic|attention required|access denied|complete the (?:security check|captcha)|enable (?:javascript and )?cookies to continue/iu;
const LOGIN = /(?:请|需要?|您?还未|尚未)(?:先)?登[录陆]|登[录陆]后(?:即?可|才能|查看|继续)|(?:sign|log) ?in (?:to (?:continue|view|see|your account|access)|required)|please (?:sign|log) ?in|(?:sign|log) ?in or (?:register|join|create)/iu;
const MASKED = /\d\*{3,}\d*\s*[（(][^（）()\n]{0,12}登录[^（）()\n]{0,8}[）)]/gu;
const LOGIN_PATH = /\/(?:log-?in|sign-?in|passport|sso|auth|account\/login|uas\/login|authwall)(?:[/.?]|$)/iu;
const CLOSED = /(?:职位|岗位|招聘|该信息|此信息)(?:信息)?.{0,6}(?:已(?:经)?(?:下线|关闭|过期|失效|下架|结束|停止|删除|暂停)|不存在(?=$|[\s，,。.!！、或了啦哦（(])|停止招聘)|(?:已停止|停止)招聘|招聘已结束|no longer (?:available|accepting|open|active|exists?|posted)|(?<!\b(?:if|once|when|until|unless) (?:the|this|a) )(?:position|job|role|vacancy|posting|opening)[^.]{0,30}(?:has been filled(?! (?:before|by|prior))|has (?:now )?(?:closed|expired|been (?:closed|removed|filled))|is (?:now )?(?:closed|filled(?! (?:before|by|prior))|expired|not available(?! (?:for|to|in|as)\b)|inactive)|(?:was |is )?not found)|applications?\b[^.]{0,40} (?:are|is|have) (?:now |been )?closed/iu;
const NEVER_LOADED = /加载中|正在加载|loading\b|enable javascript|启用 ?javascript/iu;
const SHORT_PAGE = 1_500;

/** Said by the page itself in a line of its own, not somewhere in a sentence of the description. */
export function saysClosed(page: HtmlPage): boolean {
  return [page.title, ...page.text.split("\n")].some((line) => line.length <= 160 && !line.startsWith("- ") && CLOSED.test(line));
}

export function whyNoJob(page: HtmlPage, url: URL): JobPageProblem {
  const short = page.text.length <= SHORT_PAGE;
  // "190****3775（登录后查看）" hides a number; it does not close the page.
  const said = [page.title, ...page.headings, short ? page.text : ""].join("\n").replace(MASKED, "");
  if (CAPTCHA.test(said)) return "captcha";
  if ((short && page.hasPassword) || LOGIN_PATH.test(url.pathname) || LOGIN.test(said)) return "login";
  if (saysClosed(page)) return "closed";
  if (page.hasScript && (page.text.length < 200 || NEVER_LOADED.test(page.text.slice(0, 400)))) return "script";
  return page.text.length < 10 ? "script" : "none";
}
