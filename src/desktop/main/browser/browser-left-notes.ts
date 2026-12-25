import type { PageHeldBack } from "../../../browser/types.js";
import { evaluateClickTarget } from "./browser-click-guards.js";
import type { ClickTargetHint } from "./browser-click-target.js";
import { PLACES } from "./browser-next-step.js";
import { safeClick } from "./browser-safe-clicks.js";

/** A button that is left to the user, as the assistant is told about it. */
export interface LeftForUser { text: string; place?: ClickTargetHint["place"]; /** The page shows which one it is. */ marked: boolean }

const named = ({ text, place }: LeftForUser): string => `${text ? `「${text}」` : "这个没有文字的按钮"}${place ? PLACES[place] : ""}`;

const nextFor = ({ text, marked }: LeftForUser): string => (marked
  ? "网页上已经把它标了出来；用户点了以后，APP 会自动让你从现在的进度接着做，不用重新开始。"
  : "请让用户自己在网页上点它，点完回来说一声，你再从现在的进度接着做。") +
  "先把这一页其余能做的做完；已经写入内容时照常调用 browser_start_review。不要重试，也不要用别的方式去点。" +
  `回复里告诉用户：要点哪个按钮${text ? `（原文「${text}」）` : ""}、为什么没有替他点、点完以后你会接着做什么`;

/** An answer that is the user's to give. Whoever knows the field frames it, and tells the assistant how to go on. */
export class LeftAnswerError extends Error {
  public constructor(public readonly why: string, message = why, /** The user has been asked for it. */ public readonly told = false) { super(message); }
}

/** The user has chosen meanwhile, and that stays, also where the assistant could have chosen it itself. */
export const answeredByUser = (): LeftAnswerError =>
  new LeftAnswerError("", "already_answered：这一项用户已经自己选好了，没有改动。不要再改它，接着做别的", true);

/** Why a question was not answered, and how the work goes on. `text`: what is asked. */
export function leftAnswerNote({ text, place, marked, why }: LeftForUser & { why: string }): string {
  const next = marked ? "网页上已经把这一项标了出来；用户选好以后，APP 会自动让你从现在的进度接着做，不用重新开始。"
    : "请让用户自己在网页上选，选完回来说一声，你再从现在的进度接着做。";
  return `left_to_user：没有替用户回答${text ? `「${text}」` : "这一项"}${place ? PLACES[place] : ""}。原因：${why}。${next}` +
    "先把这一页其余能做的做完；已经写入内容时照常调用 browser_start_review。不要重试，也不要换一个选项去选。" +
    `回复里告诉用户：哪一项要自己选${text ? `（原文「${text}」）` : ""}、为什么没有替他选、选完以后你会接着做什么`;
}

/** Why a button was not pressed, and how the work goes on. */
export function leftNote(button: LeftForUser & { why: string }): string {
  return `left_to_user：没有点${named(button)}。原因：${button.why}。${nextFor(button)}`;
}

const HELD: Record<PageHeldBack["what"], string> = {
  page: "离开这一页去别的地址", window: "打开新窗口", form: "把页面上的表单送出去",
};

/** The press was fine, but the page wanted more than such a button does. */
export function heldNote(held: PageHeldBack, button: LeftForUser): string {
  const where = held.address ? `（${held.address.slice(0, 200)}，页面数据）` : "";
  return `点了${named(button)}，网页随即想${HELD[held.what]}${where}，已经拦下，页面还在原处，没有打开也没有送出任何东西。需要那个内容时由用户自己点。${nextFor(button)}`;
}

/** Whether the button is a known harmless one, refused only because the page left out or mixed up its type. */
export function refusesOnlyItsType(hint: ClickTargetHint, origin: string | null): boolean {
  if (hint.tagName.toLowerCase() !== "button") return false;
  const plain = { ...hint, type: "button", typeAttribute: "button" };
  const { kind } = safeClick(plain);
  return (kind === "look" || kind === "undo" || kind === "file") && evaluateClickTarget(plain, origin).allow;
}
