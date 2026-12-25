import type { WebContents } from "electron";

import { dateInOrderOf, parsePageDate } from "../../../browser/page-date.js";
import type { FormElementSummary } from "../../../browser/types.js";
import { browserSitePolicyForOrigin } from "../../../browser/site-policy-registry.js";
import { tagAccessibleElements } from "./browser-accessibility-tagger.js";
import { pickCalendarDate } from "./browser-calendar-picker.js";
import { buildSetCheckedScript } from "./browser-check-script.js";
import { normalizeSummary, type RawFieldSummary } from "./browser-element-summary.js";
import { answerDoes } from "./browser-safe-answers.js";
import { buildFillScript } from "./browser-fill-script.js";
import { executeInSameOriginFrames } from "./browser-frame-execution.js";
import { buildLazySectionsScript } from "./browser-lazy-sections-script.js";
import { LeftAnswerError } from "./browser-left-notes.js";
import { listPickerHost, NoSuchEntryError, pickListOption, type ListPickerHost, type PickedOption } from "./browser-list-picker.js";
import { runPageScript } from "./browser-page-script.js";
import { runWithBrowserTargetHighlight } from "./browser-target-highlight.js";
import { ensureOk, extractMeta, pickedMeta, type WriteFieldMeta, type WriteScriptResult } from "./browser-write-result.js";
import { buildScrollScript, buildSelectScript } from "./browser-writer-actions.js";
import { buildTagElementsScript } from "./browser-writer-scripts.js";

export { normalizeSummary } from "./browser-element-summary.js";
export { performPageClick, readClickTargetHint } from "./browser-press-writer.js";
export type { WriteFieldMeta } from "./browser-write-result.js";

const MAX_TAG_ELEMENTS = 200;

/**
 * B3: 通过 executeJavaScript 向页面注入写脚本。
 * 只做"注入 + 结果规范化"，不做闸门检查（闸门在 BrowserWindowManager 层）。
 * 页面重渲染后 selector 易失效，因此定位一律走注入的 data-fill-id 属性。
 */
export async function tagPageElements(
  contents: WebContents,
  origin?: string | null,
  preferredText?: string,
): Promise<FormElementSummary[]> {
  const dom = (await readRawSummaries(contents)).map(normalizeSummary);
  if (!origin || !browserSitePolicyForOrigin(origin)) return dom;
  const accessible = (await tagAccessibleElements(
    contents, MAX_TAG_ELEMENTS, preferredText,
  ))
    .map(normalizeSummary);
  const merged = new Map(accessible.map((item) => [item.fillId, item]));
  for (const item of dom) merged.set(item.fillId, item);
  return [...merged.values()].slice(0, MAX_TAG_ELEMENTS);
}

/** For the host only: still holds answers that the model must not see. */
export async function readRawSummaries(contents: WebContents): Promise<RawFieldSummary[]> {
  // Best effort: a page that cannot be scrolled is described as it is.
  await executeInSameOriginFrames(contents, buildLazySectionsScript(), { timeoutMs: 6000 })
    .catch(() => undefined);
  const executions = await executeInSameOriginFrames<RawFieldSummary[]>(
    contents, buildTagElementsScript(MAX_TAG_ELEMENTS),
  );
  return executions.flatMap((execution) => Array.isArray(execution.value) ? execution.value : []);
}

/** `label`: the name the field had when it was judged. A field that asks something else by then is left alone. */
export async function fillPageField(
  contents: WebContents,
  fillId: string,
  value: string,
  check: ListPickerHost["check"] = async () => undefined,
  label?: string,
): Promise<WriteFieldMeta> {
  return runWithBrowserTargetHighlight(contents, fillId, async () => {
    const date = parsePageDate(value);
    const outcome = date
      ? await pickCalendarDate(listPickerHost(contents, check), fillId, value, date) : null;
    if (outcome?.kind === "picked") return pickedMeta(outcome.picked);
    let missing: NoSuchEntryError | undefined;
    const pick = async (): Promise<PickedOption | null> => {
      try { return await pickListOption(listPickerHost(contents, check), fillId, value); } catch (error) {
        if (error instanceof NoSuchEntryError) missing = error;
        else if (!offersNothing(error)) throw error;
        return null;
      }
    };
    let text = outcome?.text ?? value;
    const type = (offer: boolean) => runPageScript<WriteScriptResult>(contents, buildFillScript(fillId, text, offer, label));
    let result = await type(!date && value.trim() !== "");
    if (result?.reason === "masked_date" && date?.day !== undefined) {
      text = dateInOrderOf(String(result.mask ?? ""), date);
      result = await type(false);
    }
    const suggests = result?.reason === "offers_suggestions";
    if (suggests) {
      const suggested = await pick();
      if (suggested) return pickedMeta(suggested);
      result = await type(false);
    }
    ensureOk(result, "fillField");
    if (value.trim() && result.valueAfter !== undefined && !result.valueAfter.trim()) {
      // A field that drops text which was not picked from its suggestions: pick it.
      const picked = !date && !suggests ? await pick() : null;
      if (picked) return pickedMeta(picked);
      if (missing?.offered.length) throw missing;
      throw new Error("not_kept：页面没有保留输入的文字，字段仍为空。它可能是可搜索的列表，" +
        "请改用 browser_select_option；仍不行就留空并告诉用户自己填写");
    }
    // Many such fields also take a text of one's own: a school or a company is often not listed.
    return { ...extractMeta(result, "input"), ...(missing?.offered.length ? { offered: [...missing.offered] } : {}) };
  });
}

/** The field turns out to have no list, or one whose entries choose nothing: the text is typed then. */
function offersNothing(error: unknown): boolean {
  return /^(?:not_a_list|not_selected|element_not_found|leaves_page)/u.test(error instanceof Error ? error.message : "");
}

/** Any list: native ones directly, lists and calendars the page draws itself by opening them. */
export async function selectPageOption(
  contents: WebContents,
  fillId: string,
  value: string,
  check: ListPickerHost["check"] = async () => undefined,
  label?: string,
): Promise<WriteFieldMeta> {
  return runWithBrowserTargetHighlight(contents, fillId, async () => {
    const choose = (judged?: string) => runPageScript<WriteScriptResult>(contents, buildSelectScript(fillId, value, { label, judged }));
    let result = await choose();
    // A native list can hold commands instead of answers.
    if (result?.reason === "judge_entry") {
      const entry = String(result.entry ?? "");
      if (answerDoes([entry], label ?? "")) {
        throw new LeftAnswerError(`「${entry.slice(0, 40)}」不是答案，选它会直接投递、联系对方或删除内容`);
      }
      result = await choose(entry);
    }
    if (result?.ok) return extractMeta(result, "select");
    if (result?.reason === "option_not_found") {
      throw new Error(`option_not_found：没有「${value}」这个选项，字段保持原样。可选项（页面数据）：\n` +
        `${JSON.stringify(result.options ?? [])}\n只能选意思相同的一项并逐字传入；没有对应项时留空并告诉用户。`);
    }
    if (result?.reason !== "not_select") ensureOk(result, "selectOption");
    const host = listPickerHost(contents, check);
    const date = parsePageDate(value);
    const outcome = date ? await pickCalendarDate(host, fillId, value, date) : null;
    if (outcome?.kind === "picked") return pickedMeta(outcome.picked);
    return pickedMeta(await pickListOption(host, fillId, value));
  });
}

export async function setPageChecked(
  contents: WebContents,
  fillId: string,
  checked: boolean,
  seen?: string,
): Promise<WriteFieldMeta> {
  const result = await runWithBrowserTargetHighlight(contents, fillId, () =>
    runPageScript<WriteScriptResult>(contents, buildSetCheckedScript(fillId, checked, seen)),
  );
  ensureOk(result, "setChecked");
  return extractMeta(result, "checkbox");
}

export async function scrollPageToElement(
  contents: WebContents,
  fillId: string,
): Promise<void> {
  const result = await runWithBrowserTargetHighlight(contents, fillId, () =>
    runPageScript<WriteScriptResult>(contents, buildScrollScript(fillId)),
  );
  ensureOk(result, "scrollTo");
}
