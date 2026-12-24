import type { ClickTargetHint } from "./browser-click-target.js";

/** Traditional characters of the words the click rules look for, so that one list serves both. */
const SIMPLE = new Map([..."應应徵征遞递發发傳传請请報报溝沟聯联繫系歷历簡简職职崗岗開开電电話话號号碼码換换對对興兴內内確确認认無无誤误馬马繼继續续業业與与訊讯詢询顧顾問问獵猎頭头驗验證证閱阅讀读協协議议條条隱隐權权聲声規规則则個个資资處处簽签諾诺實实訂订後后點点擊击塊块動动錄录註注獲获視视頻频聘聘佈布給给這这邀邀機机貼贴"]
  .reduce<[string, string][]>((pairs, char, at, all) => at % 2 ? pairs : [...pairs, [char, all[at + 1]!]], []));

/** A page's words as a person reads them: no hidden marks, and no gaps inside a short Chinese word. */
export function plainWords(value: string | null | undefined): string {
  const text = [...(value ?? "").normalize("NFKC").replace(/\p{Cf}/gu, "")].map((char) => SIMPLE.get(char) ?? char)
    .join("").replace(/\s+/gu, " ").trim();
  if (text.length > 40) return text;
  return text.replace(/(?<=\p{Script=Han}) (?=\p{Script=Han})/gu, "")
    .replace(/^(?:\p{L} ){3,}\p{L}$/u, (spaced) => spaced.replaceAll(" ", ""));
}

/** The hint with its words made plain. Names of elements stay as they are. */
export function readableHint(hint: ClickTargetHint): ClickTargetHint {
  return {
    ...hint,
    ariaLabel: plainWords(hint.ariaLabel), text: plainWords(hint.text), value: plainWords(hint.value),
    title: plainWords(hint.title), says: (hint.says ?? []).map(plainWords), question: plainWords(hint.question),
  };
}

const PROVIDER = "(?:google|apple|facebook|linkedin|microsoft|github|wechat|indeed|xing|sso|email|phone)";
const PROVIDER_ZH = "(?:微信|qq|支付宝|钉钉|飞书|手机号?|邮箱|账号|密码|短信|验证码|扫码)";
const LOGIN = new RegExp(`^(?:${[
  `(?:立即|马上|一键|快捷|授权|安全|去|点击|我要|${PROVIDER_ZH})*(?:登录|登陆|登入)(?:并.{1,8}|或?/?注册)?`,
  "(?:使用|用|通过).{1,12}(?:登录|登陆|登入)", "(?:立即|马上|免费|快速|去|我要)*注册(?:账号)?(?:并.{1,8}|/?登录)?",
  "(?:log ?-?in|sign ?-?in)(?: (?:now|securely|with .{1,30}|to .{1,40}|and .{1,20}))?",
  `(?:continue|sign ?up|join|register) with ${PROVIDER}`, "create (?:an |my |your )?account",
].join("|")})$`, "iu");
const BY_ANOTHER_ACCOUNT = new RegExp(`${PROVIDER_ZH}|\\b${PROVIDER}\\b`, "iu");

/** Signing in or up. A plain link only opens the page for it; one that names a provider signs in at once. */
export function loginWord(hint: ClickTargetHint): string {
  const link = hint.tagName.toLowerCase() === "a" && /^https?:/iu.test(hint.href) && hint.role !== "button";
  return shownBy(hint).map(withoutMarks).find((text) =>
    LOGIN.test(text) && !(link && !BY_ANOTHER_ACCOUNT.test(text))) ?? "";
}

const ICON_THAT_SENDS =
  /(?:^|[^a-z])(?:send|submit|apply|paper-?plane|telegram-?plane|deliver|toudi|shenqing|start-?chat|greeting)(?:$|[^a-z])/iu;

/** For a button without any word: what its icon is called. */
export function iconWord(hint: ClickTargetHint): string {
  const icon = (hint.icon ?? "").replace(/(\p{Ll})(\p{Lu})/gu, "$1-$2");
  return ICON_THAT_SENDS.exec(icon)?.[0].replace(/^[^a-z]+|[^a-z]+$/giu, "") ?? "";
}

const JUST_YES = /^(?:确定|确认|是的?|好的?|继续|没问题|ok(?:ay)?|yes|sure|confirm|continue|proceed|go ahead)(?:[,，] ?.{1,12})?$/iu;
const DOES = "(?:投递|提交|发送|申请|应聘|应征|报名|送出|递交|沟通|打招呼|交换)";
const DOES_EN = "(?:submit|apply|send|share your|message)";
const ASKS_TO_SEND = new RegExp([
  `(?:确认|确定|是否|即将|将会?|是要|想要)[^。?？]{0,16}${DOES}`, `${DOES}[^。?？]{0,16}(?:吗|[?？])`,
  `${DOES}后[^。]{0,10}(?:不能|不可|无法)`, `(?:sure|ready to|want to|about to|confirm)[^.?]{0,40}\\b${DOES_EN}\\b`,
  `\\b${DOES_EN}\\b[^.?]{0,40}\\?`, "\\bsubmit (?:your |this |my |the )?application\\b",
].join("|"), "iu");

/** Asked on the page itself, where "是否提交过申请" and "have you applied before?" are ordinary questions. */
const ASKS_TO_SEND_NOW = new RegExp([
  "(?:确认|确定|现在|立即|马上|直接)(?:要|就|将)?(?:投递|提交|发送|送出|递交|申请)(?!过|了|人|的)", "是否(?:要)?(?:投递|提交|发送|送出|递交)(?!过|了|的)",
  "\\bready to (?:submit|send|apply)\\b", "\\bsure\\b[^.?]{0,24}\\b(?:submit|send|apply)\\b", "\\b(?:submit|send|apply)(?: (?:it|this|the|your|my|for|job|role|resume|cv|application))* (?:right )?now\\b",
].join("|"), "iu");

/** Whether the words of a window ask to confirm that something is sent. */
export function confirmsSending(question: string): string {
  return question.length <= 160 ? /(?:确认|确定|即将|ready to|sure)[^。.?？]{0,24}(?:投递|提交|发送|申请|送出|\b(?:submit|apply|send)\b)/iu.exec(question)?.[0] ?? "" : "";
}

/** "OK" in a window that asks whether to send: the question a click would answer, else "". */
export function questionToSend(hint: ClickTargetHint): string {
  return shownBy(hint).some((text) => JUST_YES.test(withoutMarks(text)))
    ? (ASKS_TO_SEND.exec(hint.question ?? "") ?? ASKS_TO_SEND_NOW.exec(hint.asks ?? ""))?.[0].slice(0, 60) ?? "" : "";
}

/** Everything the page shows or reads out as the name of this element. */
export function shownBy(hint: ClickTargetHint): string[] {
  return [hint.ariaLabel, hint.text, hint.tagName.toLowerCase() === "input" ? hint.value : "", hint.title, ...(hint.says ?? [])]
    .map((text) => text?.trim() ?? "").filter(Boolean);
}

function withoutMarks(text: string): string {
  return text.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
}
