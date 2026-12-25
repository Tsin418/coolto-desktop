import { evaluateClickTarget } from "../../src/desktop/main/browser/browser-click-guards.js";
import type { ClickTargetHint, PressEvidence, QuestionsAround } from "../../src/desktop/main/browser/browser-click-target.js";
import { safeClick, type SafeKind } from "../../src/desktop/main/browser/browser-safe-clicks.js";

export type More = Partial<Omit<ClickTargetHint, "evidence" | "around">> & { evidence?: Partial<PressEvidence>; around?: Partial<QuestionsAround> };

/** What the page tells about a plain button, with whatever else a test wants it to tell. */
export const clickHint = (text: string, { evidence, around, ...more }: More = {}): ClickTargetHint => ({
  tagName: "BUTTON", type: "button", typeAttribute: "button", role: null, ariaLabel: "", text, value: "", name: "", id: "", testId: "",
  title: "", href: "", className: "", download: false, inForm: false, ...more,
  evidence: { part: "", asked: "", mates: [], picks: false, title: "", typed: 0, closes: false, filters: false, alone: "", chat: false, sends: false, near: "", rows: false, over: "", ...evidence },
  ...(around ? { around: { typed: 0, chosen: 0, gone: false, turns: "", ...around } } : {}),
});

/** Both gates, as before every press: null where it is the user's. */
export const pressed = (text: string, more?: More): SafeKind | null => {
  const target = clickHint(text, more);
  return evaluateClickTarget(target, "https://hr.example").allow ? safeClick(target).kind : null;
};

export const all = (list: string): string[] => list.split("|");
/** The questions of a form around the button. */
export const FORM = { typed: 3, chosen: 1 };
