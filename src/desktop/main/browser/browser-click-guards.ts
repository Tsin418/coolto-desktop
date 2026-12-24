import { browserSitePolicyForOrigin } from "../../../browser/site-policy-registry.js";
import {
  evaluateReadOnlyWebmailClick,
  type ReadOnlyWebmailClickTarget,
} from "../../../browser/webmail-readonly-policy.js";
import { contactWord } from "./browser-contact-guard.js";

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

/** type 为规范化后的 .type；typeAttribute 为页面声明的原始 type（旧调用方可不提供）。 */
export type ClickTargetHint = ReadOnlyWebmailClickTarget & {
  typeAttribute?: string | null;
  /** It stands among the answers of a question. */
  isAnswer?: boolean;
  /** Fields of the page whose text is not the one the page came with. */
  editedFields?: number;
};

const SUBMIT_TEXT_PATTERN =
  /(提交|投递|申请|应聘|发送|发布|保存并提交|一键投递|立即投递|立即申请|\b(?:submit|send|apply|post|deliver)\b)/i;

/**
 * Last steps that never say "submit". Judged only on what a button shows: a list entry such as
 * "已完成学业" is an answer and sends nothing.
 */
const FINAL_BUTTON_PATTERN =
  /((?<!已|未)完成|报名|交卷|寄出|确认无误|\b(?:finish|finali[sz]e|complete|enrol+|register|sign up|i'?m interested|confirm (?:and|application|my|your|details))\b)/iu;

/** The whole text of something that sends, also where the page calls it an answer. */
const SEND_COMMAND_PATTERN =
  /^\s*(?:(?:确认|确定|立即|马上|一键|我要|保存并)?(?:提交|投递|申请|应聘|发送|发布)(?:申请|简历|职位|岗位)?|(?:confirm (?:and )?)?(?:submit|send|apply|post|deliver)(?: (?:now|(?:(?:my|your|the) )?(?:application|resume|cv)))?)\s*[!！。.→>›»]*\s*$/iu;

const SOFT_NEXT_PATTERN = /(下一步|继续|next|continue)/i;

export interface ClickGuardResult {
  allow: boolean;
  reason?: string;
}

export function evaluateClickTarget(
  hint: ClickTargetHint,
  origin?: string | null,
): ClickGuardResult {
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
  ]
    .map((v) => v ?? "")
    .join(" | ")
    .trim();

  if (haystack && SUBMIT_TEXT_PATTERN.test(haystack) && !isHarmlessAnswer(hint)) {
    return {
      allow: false,
      reason: `目标按钮文案疑似提交/发送（匹配到「${firstMatch(haystack, SUBMIT_TEXT_PATTERN)}」），Agent 禁止点击；请让用户手动点击最终提交按钮`,
    };
  }

  const final = finalButtonWord(hint);
  if (final) {
    return {
      allow: false,
      reason: `目标按钮疑似最后一步（匹配到「${final}」），点击可能直接送出申请，Agent 禁止点击；请让用户手动点击`,
    };
  }

  const contact = contactWord(hint);
  if (contact) {
    return {
      allow: false,
      reason: `点「${contact}」会直接联系招聘方或发出简历，Agent 禁止点击；不要换别的方式去点，请告诉用户自己点`,
    };
  }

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
    hint.id, hint.testId, hint.title,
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
  const native = tag === "input" && ["radio", "checkbox"].includes(declaredType(hint));
  if (!native && (["button", "input", "a"].includes(tag) || !["option", "radio", "checkbox"].includes(hint.role ?? ""))) {
    return false;
  }
  const shown = [hint.ariaLabel, hint.text, hint.title].map((v) => v?.trim()).filter(Boolean) as string[];
  return shown.length > 0 && !shown.some((v) => SEND_COMMAND_PATTERN.test(v));
}

function finalButtonWord(hint: ClickTargetHint): string {
  const isButton = ["button", "a", "input"].includes(hint.tagName.toLowerCase()) || hint.role === "button";
  const isAnswer = ["option", "radio", "checkbox", "switch", "menuitem", "combobox"].includes(hint.role ?? "");
  if (!isButton || isAnswer) return "";
  const shown = [hint.ariaLabel, hint.text, hint.tagName === "INPUT" ? hint.value : "", hint.title].join(" | ");
  return firstMatch(shown, FINAL_BUTTON_PATTERN);
}

function firstMatch(input: string, pattern: RegExp): string {
  const m = input.match(pattern);
  return m ? m[0] : "";
}
