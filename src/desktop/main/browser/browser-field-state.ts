import type { WebContents } from "electron";

import { browserSitePolicyForOrigin } from "../../../browser/site-policy-registry.js";
import type { FormElementSummary } from "../../../browser/types.js";
import { isSendCommand } from "./browser-click-guards.js";
import { ELEMENT_HELPERS_SCRIPT } from "./browser-element-scripts.js";
import { FIELD_FACTS_SCRIPT } from "./browser-field-facts-script.js";
import { FIELD_LABEL_SCRIPT, PLAIN_CONTROL_SCRIPT } from "./browser-field-label-script.js";
import { FIELD_SEEN_SCRIPT } from "./browser-field-seen-script.js";
import { runPageScript } from "./browser-page-script.js";

interface FieldState { shown: boolean; label: string; question: string; fixed: string }
type Named = Pick<FormElementSummary, "fillId" | "label" | "text" | "checked">;

/**
 * A page can hide a field, or ask something else in it, after its fields were listed: another answer
 * changed the form, or it was drawn anew. The value was meant for what the list said.
 */
export class BrowserFieldNames {
  readonly #named = new Map<string, Named>();
  #asked: { fillId: string; question: string } | null = null;

  public note(fields: readonly Named[]): void {
    this.#named.clear();
    for (const field of fields) this.#named.set(field.fillId, field);
  }

  /** Its own answer can become part of the name of a field, so it is not compared again. */
  public written(fillId: string): void { this.#named.delete(fillId); }

  /** What the option that was looked at last answers, as a person reads it. */
  public questionOf(fillId: string): string { return this.#asked?.fillId === fillId ? this.#asked.question : ""; }

  /** Returns what the field is called now, when that could be read. */
  public async assertUnchanged(
    contents: WebContents, fillId: string, { origin, use }: { origin: string | null; use: "write" | "click" },
  ): Promise<string | undefined> {
    // Mail sites are listed by what a screen reader hears, which has names of its own.
    if (origin && browserSitePolicyForOrigin(origin)) return undefined;
    const state = await runPageScript<Partial<FieldState> | null>(contents, buildFieldStateScript(fillId));
    if (!state || typeof state.label !== "string") return undefined;
    this.#asked = { fillId, question: typeof state.question === "string" ? state.question : "" };
    if (use === "write" && state.shown === false) {
      throw new Error("field_hidden：这个字段在页面上看不见，没有填写。如果它应该填，请用户自己在网页上看一下");
    }
    if (state.fixed && isSendCommand(state.fixed)) {
      throw new Error(`这不是要填的字段，而是「${state.fixed.slice(0, 40)}」按钮，Agent 禁止点击；请让用户自己点`);
    }
    const named = this.#named.get(fillId);
    if (!named) return state.label;
    if (differ(named.label, state.label) || (named.checked !== undefined && differ(named.text ?? "", state.question ?? ""))) {
      throw new Error(`field_changed：页面变了，这个字段现在问的是「${(state.question || state.label).slice(0, 60)}」（页面数据），` +
        "没有填写。请重新调用 browser_tag_elements 再填");
    }
    return state.label;
  }
}

/** Only two names that are both known can differ; counters, stars and "required" are no part of a name. */
function differ(before: string, now: string): boolean {
  const [a, b] = [before, now].map((name) => name.normalize("NFKC").toLowerCase().replace(/\d+\s*\/\s*\d+/gu, "")
    .replace(/必填|选填|\b(?:required|optional)\b/gu, "").replace(/[^\p{L}\p{N}]+/gu, ""));
  return !!a && !!b && a !== b;
}

export function buildFieldStateScript(fillId: string): string {
  return `(() => {
  ${ELEMENT_HELPERS_SCRIPT}
  ${FIELD_LABEL_SCRIPT}
  ${PLAIN_CONTROL_SCRIPT}
  ${FIELD_FACTS_SCRIPT}
  ${FIELD_SEEN_SCRIPT}
  const el = findEl(${JSON.stringify(fillId)});
  if (!el) return null;
  const read = (what, otherwise) => { try { return what(); } catch (e) { return otherwise; } };
  return {
    shown: read(() => isVisible(el) && !isUnseen(el) && areFramesSeen(el.ownerDocument.defaultView), true),
    label: read(() => fieldLabel(el), '').slice(0, 200), question: read(() => choiceQuestion(el), '').slice(0, 300),
    fixed: el.tagName === 'INPUT' && el.readOnly ? String(el.value || '').slice(0, 100) : '',
  };
})();`;
}
