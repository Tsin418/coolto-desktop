import { browserSitePolicyForOrigin } from "../../../browser/site-policy-registry.js";
import { evaluateReadOnlyWebmailClick } from "../../../browser/webmail-readonly-policy.js";
import { addressActs } from "../../../browser/acting-address.js";
import { calledWord, iconWord, loginWord, plainWords, questionToGiveUp, questionToSend, readableHint, shownBy } from "./browser-click-words.js";
import type { ClickTargetHint, QuestionsAround } from "./browser-click-target.js";
import { commitWord, showsToOthers } from "./browser-commit-words.js";
import { contactWord } from "./browser-contact-guard.js";
import { whyNotGoOn } from "./browser-next-step.js";
import {
  FINAL_BUTTON_PATTERN, FINAL_COMMAND_PATTERN, isCommandEntry, SEND_COMMAND_PATTERN, shortCommand, SUBMIT_CLASS_PATTERN,
  SUBMIT_NAME_PATTERN, SUBMIT_TEXT_PATTERN,
} from "./browser-send-words.js";

export type { ClickTargetHint } from "./browser-click-target.js";

/**
 * B3: 提交/发送按钮判定。用于 browser_click_element 拒绝点击提交/发送。
 * 通过页面注入脚本读取候选元素的关键属性后，在主进程用类型 + 文本正则双闸判定。
 *
 * 判定原则：
 *  1) 类型闸：<button type="submit"> / <input type="submit"|"image"> 直接拒绝；
 *     有 form owner 的 <button> 缺省或非法 type 时按 HTML 规则同样是提交控件
 *  2) 语义闸：可见文本 / aria-label / value / name / id / data-testid 命中中英文正则拒绝
 *  3) 提交别名：常见"下一步/继续"若同时位于 form 里且带 submit 语义时也拒绝
 *
 * 页面文本视为不可信数据；判定只用于「拒绝」，永远不当作「许可」凭据。
 */

const CHOICE_ROLES = ["option", "radio", "checkbox", "switch", "menuitemcheckbox", "menuitemradio"];

/** The whole text of a control that only looks like a field: pressing it would send something. */
export function isSendCommand(text: string): boolean {
  const said = plainWords(text);
  return SEND_COMMAND_PATTERN.test(said) || shortCommand([said]) !== "" ||
    contactWord({ tagName: "BUTTON", role: null, ariaLabel: "", text: said } as ClickTargetHint) !== "";
}

/** An entry of a list that does something: "提交申请", "删除简历", "立即沟通". Answers such as "主动投递" and "沟通" are none. */
export function isActionEntry(text: string): boolean {
  const said = plainWords(text);
  return isCommandEntry(said) || showsToOthers([said]) !== "" || contactWord({ tagName: "LI", role: "option", ariaLabel: "", text: said } as ClickTargetHint) !== "";
}

const NO_FORM: QuestionsAround = { typed: 0, chosen: 0, gone: false, turns: "" };
const SOFT_NEXT_PATTERN = /(下一步|继续|next|continue)/i;

export interface ClickGuardResult {
  allow: boolean;
  reason?: string;
}

/** Whether the Agent may click here. A click also reaches the button around an element or behind its label. */
export function evaluateClickTarget(
  hint: ClickTargetHint,
  origin?: string | null,
): ClickGuardResult {
  // A mailbox is no form of several pages, and has a list of its own for what may be pressed.
  const page = { steps: hint.steps, beside: hint.beside, place: hint.place,
    around: origin && browserSitePolicyForOrigin(origin) ? NO_FORM : hint.around };
  for (const reached of hint.reaches ?? []) {
    const result = evaluateOne(readableHint({ ...reached, ...page }), undefined);
    if (!result.allow) return result;
  }
  return evaluateOne(readableHint({ ...hint, ...page }), origin);
}

function evaluateOne(hint: ClickTargetHint, origin: string | null | undefined): ClickGuardResult {
  const type = declaredType(hint);
  const tag = hint.tagName.toLowerCase();
  if (tag === "input" && (type === "submit" || type === "image")) {
    return { allow: false, reason: "目标是 <input type=submit/image>，属于提交控件，Agent 禁止点击" };
  }
  if (tag === "button" && type === "submit") {
    return { allow: false, reason: "目标是 <button type=submit>，属于提交控件，Agent 禁止点击" };
  }
  if (isFormSubmitControl(hint)) {
    return {
      allow: false,
      reason: "目标是表单内未声明或非法 type 的按钮，按 HTML 规则点击即提交表单，Agent 禁止点击",
    };
  }

  const haystack = [
    hint.ariaLabel,
    hint.text,
    hint.value,
    hint.name,
    hint.id,
    hint.testId,
    hint.title,
    ...(hint.says ?? []),
  ]
    .map((v) => v ?? "")
    .join(" | ")
    .trim();

  if (hint.painted && shownBy(hint).length === 0) {
    return { allow: false, reason: "这个按钮的字是画上去的，看不出它做什么，Agent 禁止点击；请让用户自己看清后再点" };
  }
  if (haystack && SUBMIT_TEXT_PATTERN.test(haystack) && !isHarmlessAnswer(hint) && !isRecordTitle(hint)) {
    return {
      allow: false,
      reason: `目标按钮文案疑似提交/发送（匹配到「${firstMatch(haystack, SUBMIT_TEXT_PATTERN)}」），Agent 禁止点击；请让用户手动点击最终提交按钮`,
    };
  }

  const command = isAnswerRole(hint) ? "" : shortCommand(shownBy(hint));
  if (command) return { allow: false, reason: `「${command.slice(0, 40)}」会送出或放弃申请，Agent 禁止点击；请让用户自己点` };
  const commits = isAnswerRole(hint) ? showsToOthers(shownBy(hint)) : commitWord(shownBy(hint));
  if (commits) {
    return { allow: false, reason: `「${commits.slice(0, 40)}」一点就生效（付款、签约、开考、授权、答复邀请、让别人看到资料等），要由用户自己决定，Agent 禁止点击；请让用户自己点` };
  }
  const final = finalButtonWord(hint);
  if (final) {
    return {
      allow: false,
      reason: `目标按钮疑似最后一步（匹配到「${final}」），点击可能直接送出申请，Agent 禁止点击；请让用户手动点击`,
    };
  }

  const hidden = SUBMIT_NAME_PATTERN.exec([hint.name, hint.id, hint.testId].join(" "))?.[0] ||
    SUBMIT_CLASS_PATTERN.exec(hint.className ?? "")?.[0].trim() || iconWord(hint) || calledWord(hint) ||
    (hint.tagName.toLowerCase() === "a" && addressActs(hint.href) ? new URL(hint.href).pathname.slice(0, 60) : "");
  if (hidden && !isHarmlessAnswer(hint)) {
    return { allow: false, reason: `目标的名称、图标或地址表明它会提交或发送（「${hidden}」），Agent 禁止点击；请让用户自己点` };
  }
  const question = questionToSend(hint);
  if (question) {
    return { allow: false, reason: `这个按钮回答的是「${question}」，点了就会送出，Agent 禁止点击；请让用户自己点` };
  }
  const lost = questionToGiveUp(hint);
  if (lost) {
    return { allow: false, reason: `这个按钮回答的是「${lost}」，点了会丢掉已有内容，Agent 禁止点击；请让用户自己决定` };
  }
  const login = loginWord(hint);
  if (login) {
    return { allow: false, reason: `「${login.slice(0, 40)}」是登录或注册，只能由用户自己操作；请告诉用户登录好以后再继续` };
  }

  const contact = contactWord(hint);
  if (contact) {
    return {
      allow: false,
      reason: `点「${contact}」会直接联系招聘方或发出简历，Agent 禁止点击；不要换别的方式去点，请告诉用户自己点`,
    };
  }

  const further = whyNotGoOn(hint);
  if (further) return { allow: false, reason: further };

  if (
    hint.inForm &&
    haystack &&
    SOFT_NEXT_PATTERN.test(haystack) &&
    (type === "submit" || (tag === "button" && !type))
  ) {
    return {
      allow: false,
      reason:
        "目标位于表单内且是 submit/未声明 type 的按钮，含「下一步/继续」等推进语义，" +
        "为避免误触发提交流程，Agent 禁止点击",
    };
  }

  if (origin && browserSitePolicyForOrigin(origin)) {
    return evaluateReadOnlyWebmailClick(origin, hint);
  }

  return { allow: true };
}

export function isSubmissionTarget(hint: ClickTargetHint): boolean {
  const type = declaredType(hint);
  const tag = hint.tagName.toLowerCase();
  if ((tag === "input" && ["submit", "image"].includes(type)) ||
      (tag === "button" && type === "submit")) return true;
  const haystack = [
    hint.ariaLabel, hint.text, hint.value, hint.name,
    hint.id, hint.testId, hint.title, ...(hint.says ?? []),
  ].join(" | ");
  if ((SUBMIT_TEXT_PATTERN.test(haystack) && !isHarmlessAnswer(hint)) || finalButtonWord(hint)) return true;
  return hint.inForm && SOFT_NEXT_PATTERN.test(haystack) &&
    (type === "submit" || (tag === "button" && !type));
}

/** 页面声明的 type；没有 typeAttribute 的旧 hint 退回 type，保持表单外按钮的既有判定。 */
function declaredType(hint: ClickTargetHint): string {
  const raw = hint.typeAttribute === undefined ? hint.type : hint.typeAttribute;
  return (raw ?? "").toLowerCase();
}

/** HTML：有 form owner 时，type 缺省/非法的 <button> 与 <input type=submit|image> 点击即提交。 */
function isFormSubmitControl(hint: ClickTargetHint): boolean {
  if (!hint.inForm) return false;
  const type = (hint.type ?? "").toLowerCase();
  const tag = hint.tagName.toLowerCase();
  if (tag === "input") return type === "submit" || type === "image";
  return tag === "button" && type !== "button" && type !== "reset";
}

/**
 * An entry of a list, a radio button or a checkbox chooses and sends nothing, so words such as
 * "Post Graduate" or "已提交离职" are only its content. One that reads as a command still counts.
 */
function isHarmlessAnswer(hint: ClickTargetHint): boolean {
  const tag = hint.tagName.toLowerCase();
  const native = isNativeChoice(hint);
  if (!native && !hint.opensList && (["button", "input", "a"].includes(tag) || !CHOICE_ROLES.includes(hint.role ?? ""))) return false;
  const shown = [hint.ariaLabel, hint.text, hint.title, ...(hint.says ?? [])].map((v) => v?.trim()).filter(Boolean) as string[];
  return (native || shown.length > 0) && !shown.some((v) => SEND_COMMAND_PATTERN.test(v));
}

/** "投递记录" opens a list. */
function isRecordTitle(hint: ClickTargetHint): boolean {
  const shown = shownBy(hint);
  return shown.length > 0 && shown.every((text) => /^(?:查看)?(?:我的)?(?:投递|申请|应聘)(?:记录|历史|进度|须知|指南|说明)$/u.test(text)) &&
    !SUBMIT_TEXT_PATTERN.test([hint.name, hint.id, hint.testId].join(" "));
}

function finalButtonWord(hint: ClickTargetHint): string {
  const isButton = ["button", "a", "input"].includes(hint.tagName.toLowerCase()) || hint.role === "button";
  if (isAnswerRole(hint)) return "";
  if (isButton) return firstMatch(shownBy(hint).join(" | "), FINAL_BUTTON_PATTERN);
  // A page also draws buttons from plain elements; there only the whole text tells them from content.
  return hint.isAnswer ? "" : shownBy(hint).find((text) => FINAL_COMMAND_PATTERN.test(text)) ?? "";
}

function isAnswerRole(hint: ClickTargetHint): boolean {
  return [...CHOICE_ROLES, "menuitem", "combobox"].includes(hint.role ?? "") || isNativeChoice(hint);
}

function isNativeChoice(hint: ClickTargetHint): boolean {
  return hint.tagName.toLowerCase() === "input" && ["radio", "checkbox"].includes(declaredType(hint));
}

function firstMatch(input: string, pattern: RegExp): string {
  const m = input.match(pattern);
  return m ? m[0] : "";
}
