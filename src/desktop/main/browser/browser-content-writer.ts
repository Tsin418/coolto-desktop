import type { WebContents } from "electron";

import { parsePageDate } from "../../../browser/page-date.js";
import type { FormElementSummary } from "../../../browser/types.js";
import { browserSitePolicyForOrigin } from "../../../browser/site-policy-registry.js";
import { tagAccessibleElements } from "./browser-accessibility-tagger.js";
import { pickCalendarDate } from "./browser-calendar-picker.js";
import { buildSetCheckedScript } from "./browser-check-script.js";
import type { ClickTargetHint } from "./browser-click-guards.js";
import { normalizeSummary, type RawFieldSummary } from "./browser-element-summary.js";
import { buildFillScript } from "./browser-fill-script.js";
import type { BrowserFieldWriteMeta } from "./browser-fill-log.js";
import { executeInSameOriginFrames } from "./browser-frame-execution.js";
import { buildLazySectionsScript } from "./browser-lazy-sections-script.js";
import { listPickerHost, NoSuchEntryError, pickListOption, type ListPickerHost, type PickedOption } from "./browser-list-picker.js";
import { runPageScript } from "./browser-page-script.js";
import {
  runWithBrowserClickTargetHighlight,
  runWithBrowserTargetHighlight,
} from "./browser-target-highlight.js";
import { buildClickScript, buildScrollScript, buildSelectScript } from "./browser-writer-actions.js";
import { buildTagElementsScript } from "./browser-writer-scripts.js";

export { normalizeSummary } from "./browser-element-summary.js";

const MAX_TAG_ELEMENTS = 200;

/** What a write left behind: `valueAfter` is what the page shows, not what was asked for. */
export interface WriteFieldMeta extends BrowserFieldWriteMeta {
  /** The page's own complaint about the value; page data. */
  problem: string;
  newFields: number;
  waiting?: boolean;
  offered?: string[];
}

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

export async function fillPageField(
  contents: WebContents,
  fillId: string,
  value: string,
  check: ListPickerHost["check"] = async () => undefined,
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
    const type = (offer: boolean) => runPageScript<WriteScriptResult>(
      contents, buildFillScript(fillId, outcome?.text ?? value, offer),
    );
    let result = await type(!date && value.trim() !== "");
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
): Promise<WriteFieldMeta> {
  return runWithBrowserTargetHighlight(contents, fillId, async () => {
    const result = await runPageScript<WriteScriptResult>(contents, buildSelectScript(fillId, value));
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
): Promise<WriteFieldMeta> {
  const result = await runWithBrowserTargetHighlight(contents, fillId, () =>
    runPageScript<WriteScriptResult>(contents, buildSetCheckedScript(fillId, checked)),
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

/**
 * 点击的两阶段：先读元素属性回传主进程判定，若判定放行再执行点击。
 * 拆两阶段是为了把「是否为提交按钮」的决策留在主进程（可测、可加正则），
 * 而不是硬塞进注入脚本里。
 */
export async function readClickTargetHint(
  contents: WebContents,
  fillId: string,
  written: readonly string[] = [],
): Promise<ClickTargetHint | null> {
  return runPageScript<ClickTargetHint | null>(contents, buildClickScript(fillId, "read", written));
}

export async function performPageClick(
  contents: WebContents,
  fillId: string,
): Promise<void> {
  const result = await runWithBrowserClickTargetHighlight(contents, fillId, () =>
    runPageScript<WriteScriptResult>(contents, buildClickScript(fillId, "click")),
  );
  if (result?.clicked === false) {
    throw new Error(result.reason ?? "click 未执行");
  }
  ensureOk(result, "click");
}

interface WriteScriptResult {
  ok: boolean;
  clicked?: boolean;
  reason?: string;
  options?: string[];
  valueBefore?: string;
  valueAfter?: string;
  label?: string;
  elementType?: string;
  problem?: string;
  newFields?: number;
}

function ensureOk(result: WriteScriptResult, op: string): void {
  if (!result || result.ok) return;
  if (result.reason === "opens_a_list") {
    throw new Error("opens_a_list：该字段不能打字，请用 browser_select_option 从列表或日历中选择");
  }
  throw new Error(result.reason ?? `${op} 执行失败`);
}

function pickedMeta(picked: PickedOption): WriteFieldMeta {
  return {
    elementType: "choice", label: picked.label, valueBefore: picked.before.slice(0, 500),
    valueAfter: picked.shown.slice(0, 500), problem: picked.problem, newFields: 0,
    ...(picked.waiting ? { waiting: true } : {}),
  };
}

const ELEMENT_TYPES = ["input", "textarea", "select", "checkbox", "radio", "contenteditable"] as const;

function extractMeta(
  result: WriteScriptResult,
  fallbackType: WriteFieldMeta["elementType"],
): WriteFieldMeta {
  return {
    valueBefore: String(result?.valueBefore ?? "").slice(0, 500),
    valueAfter: String(result?.valueAfter ?? ""),
    label: String(result?.label ?? "").slice(0, 200),
    elementType: ELEMENT_TYPES.find((type) => type === result?.elementType) ?? fallbackType,
    problem: String(result?.problem ?? "").slice(0, 160),
    newFields: Number(result?.newFields ?? 0),
  };
}
