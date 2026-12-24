import { plainWords } from "../../../browser/plain-words.js";
import type { ClickTargetHint } from "./browser-click-target.js";

export { plainWords } from "../../../browser/plain-words.js";

/** The hint with its words made plain. Names of elements stay as they are. */
export function readableHint(hint: ClickTargetHint): ClickTargetHint {
  return {
    ...hint,
    ariaLabel: plainWords(hint.ariaLabel), text: plainWords(hint.text), value: plainWords(hint.value),
    title: plainWords(hint.title), says: (hint.says ?? []).map(plainWords), question: plainWords(hint.question),
    ...(hint.asks === undefined ? {} : { asks: plainWords(hint.asks) }),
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
  /(?:^|[^a-z])(?:send|submit|apply|paper-?plane|telegram-?plane|deliver|toudi|tijiao|fasong|shenqing|goutong|liaotian|(?:da-?)?zhaohu|start-?chat|greeting)(?:$|[^a-z])/iu;

/** For a button without any word: what its icon is called. */
export function iconWord(hint: ClickTargetHint): string {
  const icon = (hint.icon ?? "").replace(/(\p{Ll})(\p{Lu})/gu, "$1-$2");
  return ICON_THAT_SENDS.exec(icon)?.[0].replace(/^[^a-z]+|[^a-z]+$/giu, "") ?? "";
}

const CALLS = /([\w$]*(?:submit|toudi|tijiao|fasong|deliver|apply|send_?(?:resume|cv|message|msg|application)|start_?chat|greet)[\w$]*)\s*\(/giu;
const CALLS_OTHERWISE = /filter|search|query|draft|save|valid|check|theme|coupon|sort|style|change|preview/iu;

/** What the code of a button calls, such as "submitApply". A bare `submit()` may only start a search. */
export function calledWord(hint: ClickTargetHint): string {
  const names = [...(hint.code ?? "").matchAll(CALLS)].map((call) => call[1]!).filter((name) => !CALLS_OTHERWISE.test(name));
  const saysNothing = shownBy(hint).every((text) => SAYS_NOTHING.test(withoutMarks(text)));
  return names.find((name) => saysNothing || !/^submit$/iu.test(name)) ?? "";
}
const SAYS_NOTHING = /^(?:|确[定认]|好[的了]?|是的?|完成|去吧|继续|ok(?:ay)?|yes|done|go|sure|confirm)$/iu;

const JUST_YES = /^(?:确定|确认|是的?|好的?|继续|没问题|没错|可以|对的?|行|嗯|就这[份样个]|选好了|用这份.{0,4}|走起|冲|马上发|ok(?:ay)?|y(?:es|ep|eah)?|sure|confirm|continue|proceed|go ahead|do it|let'?s (?:go|do it)|looks good|sounds good)(?:[,，] ?.{1,12})?$/iu;
const DOES = "(?:投递|提交|发送|申请|应聘|应征|报名|送出|递交|沟通|打招呼|交换)";
const DOES_EN = "(?:submit|apply|send|share your|message)";
const ASKS_TO_SEND = new RegExp([
  `(?:确认|确定|是否|即将|将会?|是要|想要)[^。?？]{0,16}${DOES}`, `${DOES}[^。?？]{0,16}(?:吗|[?？])`,
  `${DOES}后[^。]{0,10}(?:不能|不可|无法)`, `(?:sure|ready to|want to|about to|confirm)[^.?]{0,40}\\b${DOES_EN}\\b`,
  "选择[^。?？]{0,6}(?:投递|发送)的?(?:附件|在线)?简历", "选择(?:一份)?简历[^。?？]{0,6}(?:投递|发送)", "(?:投递|申请)确认",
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

/** What else a window offers besides going ahead: to leave it, or to change something first. */
const OTHERWISE = new RegExp("^(?:取消|否|不|关闭|关掉|返回|稍后|暂不|再想|再看|以后|放弃|我再|下次|no\\b|cancel|close|back|later|not now|dismiss|skip|never)" +
  "|添加|新增|上传|展开|收起|编辑|修改|更换|更改|重新|换一|预览|查看|下载|保存|复制|选择|切换|了解|详情|\\b(?:add|upload|edit|change|preview|view|download|save|select|choose|show|hide|more|learn)\\b", "iu");
const CLOSES = /[×✕✖❌╳]|(?:^|[^a-z])(?:close|cancel|times|cross|dismiss|x-?mark|guanbi|quxiao)(?:$|[^a-z])/iu;
const SHORT_WINDOW = 90;

/** In a small window that only asks whether to send, every button that is no way out says yes: "✅", "就这份". */
function goesAhead(hint: ClickTargetHint): boolean {
  if (!hint.question || hint.question.length > SHORT_WINDOW || ["option", "radio", "checkbox", "switch", "combobox"].includes(hint.role ?? "") ||
    hint.tagName.toLowerCase() === "input" && !["button", "submit"].includes(hint.type ?? "")) return false;
  const shown = shownBy(hint);
  // "投递后 HR 会联系您" with "我知道了" only tells something.
  if (!/[?？吗]|是否/u.test(hint.question) && shown.some((text) => /^(?:我)?知道了$|^got it$|^了解$/iu.test(withoutMarks(text)))) return false;
  return !shown.some((text) => OTHERWISE.test(withoutMarks(text)) || CLOSES.test(text)) && !CLOSES.test(hint.icon ?? "");
}

/** "OK" in a window that asks whether to send: the question a click would answer, else "". */
export function questionToSend(hint: ClickTargetHint): string {
  if (goesAhead(hint)) {
    const asked = ASKS_TO_SEND.exec(hint.question ?? "")?.[0];
    if (asked) return asked.slice(0, 60);
  }
  return shownBy(hint).some((text) => JUST_YES.test(withoutMarks(text)))
    ? (ASKS_TO_SEND.exec(hint.question ?? "") ?? ASKS_TO_SEND_NOW.exec(hint.asks ?? ""))?.[0].slice(0, 60) ?? "" : "";
}

const GIVES_UP = "(?:删除|移除|清空|清除|放弃|撤回|撤销|覆盖|注销|重置|(?:退出|离开)(?:当前|本|该|此)?(?:页|编辑|登录|流程|填写|$|[?？吗])|取消(?:投递|申请|报名|面试))";
const GIVES_UP_EN = "(?:delete|remove|discard|withdraw|clear|overwrite|reset|leave (?:(?:this|the) )?(?:page|form|site|without)|cancel (?:your|this|the|my))";
/** "是否离开过" and "have you ever left?" ask about the past. */
const ASKS_TO_GIVE_UP = new RegExp([
  `(?:确定|确认|真的|是否)(?:要|想要?|现在|立即|永久|直接)*${GIVES_UP}(?!过|了)`, `(?:删除|清空|撤回|放弃|离开|覆盖)后?[^。?？]{0,14}(?:不可|不能|无法|丢失|不保存|不会保存)`,
  `\\b(?:sure|want to|really|confirm)\\b[^.?]{0,40}\\b${GIVES_UP_EN}\\b`, `^(?:permanently )?${GIVES_UP_EN}\\b[^.?]{0,60}\\?`,
].join("|"), "iu");
const YES_GIVE_UP = new RegExp(`^(?:是[,，]?|yes,? ?|确认|确定|仍然?|继续)?(?:${GIVES_UP}|退出|离开|${GIVES_UP_EN}|leave).{0,8}$`, "iu");

/** "Yes" under a question whether to delete or leave: what would be lost is the user's to give up. */
export function questionToGiveUp(hint: ClickTargetHint): string {
  return shownBy(hint).map(withoutMarks).some((text) => JUST_YES.test(text) || YES_GIVE_UP.test(text))
    ? [hint.question, hint.asks].map((asked) => ASKS_TO_GIVE_UP.exec(asked ?? "")?.[0]).find(Boolean)?.slice(0, 60) ?? "" : "";
}

/** Everything the page shows or reads out as the name of this element. */
export function shownBy(hint: ClickTargetHint): string[] {
  return [hint.ariaLabel, hint.text, hint.tagName.toLowerCase() === "input" ? hint.value : "", hint.title, ...(hint.says ?? [])]
    .map((text) => text?.trim() ?? "").filter(Boolean);
}

function withoutMarks(text: string): string {
  return text.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
}
