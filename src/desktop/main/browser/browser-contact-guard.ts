import type { ClickTargetHint } from "./browser-click-guards.js";

/**
 * Buttons that reach a recruiter the moment they are pressed: a greeting, a chat, a resume, or an
 * exchange of phone numbers. They never say "submit", and only the user presses them.
 */

const WHO = "(?:(?:和|与|跟|找|向|给|对)?(?:他|她|它|ta|hr|boss|对方|招聘者|招聘官|招聘方|老板|企业|公司|猎头|顾问))";
const NOW = "(?:立即|马上|继续|现在|直接|开始|在线|我要|我想|一键|点击|再次|主动|同意|请求|申请|发起|去)";
const NUMBER = "(?:微信|电话|手机|联系方式)(?:号码?)?";
const CHAT = "(?:沟通|聊一聊|聊聊(?:看)?|聊天|开聊|聊|私聊|私信|联系)";
const GREET = "(?:打个?招呼|打声招呼|问好|问个好|发(?:条)?(?:消息|私信)|建立联系|加(?:为)?好友|添加好友)";
const RESUME = "(?:(?:发|投|递)(?:个|份|送)?(?:一份)?(?:我的)?(?:在线|附件)?简历)";
const SWAP = `(?:交?换(?:一下)?(?:个)?${NUMBER}|(?:加|索要)(?:${WHO}的?)?${NUMBER})`;

/** The whole text of the button, without spaces and marks. */
const ZH_COMMAND = new RegExp(
  `^(?:${NOW}|${WHO})*(?:${CHAT}|${GREET}|${RESUME}|${SWAP})(?:${WHO})?(?:一下)?(?:吧)?$`, "iu");
/** Too short to be sure about on a link: "沟通" is also the name of a page. */
const ZH_ONE_WORD = /^(?:沟通|聊天|聊|联系|私信|私聊)$/u;
const ZH_INTEREST = /^(?:我)?(?:很|非常)?(?:对?(?:此|该|这个)(?:职位|岗位)?)?(?:感兴趣|有兴趣)$/u;
/** Inside the longer text of a button, such as "立即沟通 李女士 · HR". */
const ZH_INSIDE = new RegExp(
  `(?<!已|怎么|如何|自动|添|增|更|切|兑)(?:(?:立即|马上|继续|开始|在线)沟通|打(?:个|声)?招呼|聊一聊|聊聊|${WHO}聊|${RESUME}|${SWAP})(?!语|过|设置|模板|方式|记录|历史|攻略|技巧|指南)`, "iu");

const PERSON = "(?:the |this |your )?(?:recruiter|hiring (?:manager|team)|hr|employer|poster|him|her|them|me)";
const EN_COMMAND = new RegExp(`^(?:${[
  "connect", "inmail", "message", "chat", "chat now", "start (?:a )?chat(?:ting)?", "say (?:hi|hello)",
  `(?:connect|chat|talk|speak|get in touch) (?:with|to) ${PERSON}`, `(?:message|contact|inmail|call|text) ${PERSON}`,
  "send (?:an? |your )?(?:message|inmail|invitation|invite|connection request|resume|cv|note)(?: to .{1,80})?",
  "invite .{1,80} to connect", "express interest", "(?:i am |i'm )?interested",
  "(?:share|exchange) (?:my |your )?(?:resume|cv|profile|phone(?: number)?|contact(?: details| info)?)(?: with .{1,80})?",
].join("|")})$`, "iu");
/** "Message Priya Shah": the label of a button on the page of a person. */
const EN_MESSAGE_PERSON = /^(?:Message|InMail) (?!Settings|Preferences|History|Templates?|Cent(?:er|re)|Board|Type|Us\b)\p{Lu}[\p{L}'’.-]*(?: \p{Lu}[\p{L}'’.-]*){0,4}$/u;

/** Only the words of a possible answer; pressing it on a questionnaire tells nobody anything yet. */
const MAY_BE_AN_ANSWER = /^(?:connect|message|inmail|chat|(?:i am |i'm )?interested)$/iu;
const MAX_BUTTON_TEXT = 40;

/** The words that make this a button for contacting somebody, or "" when it is none. */
export function contactWord(hint: ClickTargetHint): string {
  const tag = hint.tagName.toLowerCase();
  const typed = (hint.typeAttribute ?? hint.type ?? "").toLowerCase();
  const role = (hint.role ?? "").toLowerCase();
  if (["textarea", "select"].includes(tag) || ["textbox", "searchbox", "combobox", "tab"].includes(role)) return "";
  if (tag === "input" && !["button", "submit", "image", "reset", "radio", "checkbox"].includes(typed)) return "";
  const link = tag === "a" && /^https?:/iu.test(hint.href) && role !== "button";
  const button = tag === "button" || tag === "input" || role === "button" || (tag === "a" && !link);
  const answer = Boolean(hint.isAnswer) || tag === "label" || ["option", "radio", "checkbox", "switch"].includes(role) ||
    ["radio", "checkbox"].includes(tag === "input" ? typed : "");
  for (const shown of [hint.ariaLabel, hint.text, tag === "input" ? hint.value : "", hint.title]) {
    const text = plain(shown);
    if (!text) continue;
    const squeezed = text.replace(/\s+/gu, "");
    const maybe = (!link && ZH_INTEREST.test(squeezed)) || MAY_BE_AN_ANSWER.test(text);
    if (maybe && !answer) return text;
    if (!maybe && isCommand(text, squeezed) && !((link || answer) && ZH_ONE_WORD.test(squeezed))) return text.slice(0, MAX_BUTTON_TEXT);
    const inside = button && !answer && squeezed.length <= MAX_BUTTON_TEXT ? ZH_INSIDE.exec(squeezed)?.[0] : undefined;
    if (inside) return inside;
  }
  return "";
}

function isCommand(text: string, squeezed: string): boolean {
  return ZH_COMMAND.test(squeezed) || EN_COMMAND.test(text) || EN_MESSAGE_PERSON.test(text);
}

/** Without icons, arrows, counters and marks around the words. */
function plain(value: string | null | undefined): string {
  return (value ?? "").normalize("NFKC").replace(/\s+/gu, " ")
    .replace(/^[^\p{L}\p{N}]+|(?:\s*\(\d{1,4}\+?\))?[^\p{L}\p{N}]*$/gu, "").trim().slice(0, 200);
}
