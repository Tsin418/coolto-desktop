import { isArrowOnly } from "./browser-arrow-icon.js";
import type { ClickTargetHint } from "./browser-click-target.js";
import { plainWords, shownBy } from "./browser-click-words.js";

const OTHERWISE = "添加|新增|增加|上传|浏览|查看|阅读|加载|搜索|选择|编辑|修改|了解|逛|沟通|聊|深造|教育|学习|攻读";
const OTHERWISE_EN = "month|year|week|day|slide|image|photo|picture|video|job|adding|browsing|reading|editing|uploading|shopping|searching|exploring|looking|steps";
const PART = "(?:步|页|题|项(?!目)|张|环节|部分|节|屏|个(?!月|年|周|岗位|职位|公司))";
/** Written on a button, in any place of its text. */
const GO_ON = new RegExp([
  `下一${PART}`, "^下[步页题]$", `(?<!不)继续(?!${OTHERWISE})`,
  `(?<!what'?s |happens |don'?t |not )\\b(?:next|continue|proceed)\\b(?!,? (?:${OTHERWISE_EN})s?\\b)`,
  "^(?:weiter|suivant|continuer|siguiente|continuar|avanti|volgende|próximo|次へ|次に進む|続ける|다음|계속)$",
].join("|"), "iu");
/** The whole text of something that is no button by itself: an answer may be called 继续教育. */
const GO_ON_COMMAND = new RegExp(`^(?:(?:[保储儲暂暫]存|确认)?[并,，&\\s]{0,2}(?:进入|去|前往|点击)?(?:下一${PART}|下页|继续(?:填写)?)|` +
  "(?:save (?:and|&) )?(?:next|continue|proceed)(?: step| page)?)(?:\\s*[:：(（].{0,20})?$", "iu");
const ARROW = /^\s*[→➔➜➞⇒]\s*$/u;
const ANSWERS = ["option", "radio", "checkbox", "switch", "menuitem", "menuitemcheckbox", "menuitemradio"];

/** The words of a button that leads to the next page of a form, else "". */
export function goOnWord(hint: ClickTargetHint): string {
  const tag = hint.tagName.toLowerCase();
  const role = hint.role ?? "";
  const isButton = (["button", "a"].includes(tag) || (tag === "input" && !["radio", "checkbox"].includes(hint.type ?? "")) ||
    ["button", "link"].includes(role)) && !ANSWERS.includes(role) && !hint.isAnswer;
  // Nothing else is written on it. A calendar and pictures have such buttons too.
  if (isArrowOnly(hint) && !ANSWERS.includes(role) && !hint.isAnswer) return "→";
  if (hint.tagName.toLowerCase() === "button" && shownBy(hint).every((text) => ARROW.test(text)) && shownBy(hint).length) return "→";
  return shownBy(hint).map((text) => plainWords(text).replace(/^[^\p{L}]+|[^\p{L}\p{N}]+$/gu, ""))
    .find((text) => text.length <= 40 && (isButton ? GO_ON : GO_ON_COMMAND).test(text)) ?? "";
}

/** Also turns the pages of a list, a calendar or pictures. "下一步" and "Continue" do not. */
const TURNS_A_PAGE = /^(?:→|(?:go to )?(?:the )?next(?: (?:page|results?))?|下一?页|下一[张项个]|次へ|다음|weiter|suivant|siguiente)$/iu;

/** Whether this is the "next" of a list, a calendar, pictures or a guide, and not of a form. */
export function turnsSomethingElse(hint: ClickTargetHint, word: string): boolean {
  const { around } = hint;
  if (!around) return false;
  if (around.turns === "guide") return !/存|save/iu.test(word);
  if (!TURNS_A_PAGE.test(word)) return false;
  return ["calendar", "pictures", "list"].includes(around.turns) || (around.turns === "rows" && around.typed === 0 && !around.gone);
}
