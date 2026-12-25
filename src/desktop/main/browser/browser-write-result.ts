import type { BrowserFieldWriteMeta } from "./browser-fill-log.js";
import type { PickedOption } from "./browser-list-picker.js";

/** The element is not what it was when it was judged. Nothing was written or pressed. */
export class PageChangedError extends Error {
  public constructor() {
    super("page_changed：动手之前网页换掉了这个元素，没有操作。请重新调用 browser_tag_elements 看一下现在的页面");
  }
}

/** Acts on exactly what was judged. If the page puts something else there, that is judged once more. */
export async function actOnWhatWasSeen<S, T>(seen: S, look: () => Promise<S>, act: (seen: S) => Promise<T>): Promise<T> {
  try { return await act(seen); } catch (error) {
    if (!(error instanceof PageChangedError)) throw error;
    return act(await look());
  }
}

/** What a write left behind: `valueAfter` is what the page shows, not what was asked for. */
export interface WriteFieldMeta extends BrowserFieldWriteMeta {
  /** The page's own complaint about the value; page data. */
  problem: string;
  newFields: number;
  waiting?: boolean;
  offered?: string[];
}

export interface WriteScriptResult {
  ok: boolean;
  clicked?: boolean;
  reason?: string;
  options?: string[];
  /** The order a masked date box asks for. */
  mask?: string;
  /** The entry of a native list that would be chosen. */
  entry?: string;
  valueBefore?: string;
  valueAfter?: string;
  label?: string;
  elementType?: string;
  problem?: string;
  newFields?: number;
}

export function ensureOk(result: WriteScriptResult, op: string): void {
  if (!result || result.ok) return;
  if (result.reason === "changed") throw new PageChangedError();
  if (result.reason === "opens_a_list") {
    throw new Error("opens_a_list：该字段不能打字，请用 browser_select_option 从列表或日历中选择");
  }
  throw new Error(result.reason ?? `${op} 执行失败`);
}

export function pickedMeta(picked: PickedOption): WriteFieldMeta {
  return {
    elementType: "choice", label: picked.label, valueBefore: picked.before.slice(0, 500),
    valueAfter: picked.shown.slice(0, 500), problem: picked.problem, newFields: 0,
    ...(picked.waiting ? { waiting: true } : {}),
  };
}

const ELEMENT_TYPES = ["input", "textarea", "select", "checkbox", "radio", "contenteditable"] as const;

export function extractMeta(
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
