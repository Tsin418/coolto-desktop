import type { WebContents } from "electron";

import type { BrowserFieldWriteRecord, FileUploadOutcome } from "../../../browser/types.js";
import { ELEMENT_HELPERS_SCRIPT } from "./browser-element-scripts.js";
import { FIELD_LABEL_SCRIPT } from "./browser-field-label-script.js";
import { uploadFileInput } from "./browser-file-uploader.js";
import type { BrowserFieldWriteMeta } from "./browser-fill-log.js";
import { runPageScript } from "./browser-page-script.js";

const FALLBACK_LABEL = "文件附件";

/** What the page calls a file field; its input is usually hidden behind a styled button. */
export async function readFileFieldLabel(contents: WebContents, fillId: string): Promise<string> {
  const label = await runPageScript<unknown>(contents, buildFileLabelScript(fillId)).catch(() => "");
  return typeof label === "string" && label ? label.slice(0, 200) : FALLBACK_LABEL;
}

/** Uploads and reports the change like any other filled field, so the review shows the file. */
export async function uploadPageFile(
  target: { webContents: WebContents; origin: string | null },
  fillId: string,
  picker: { pick(options: { accept: string; multiple: boolean }): Promise<string[]> },
  registeredPaths?: readonly string[],
): Promise<{ outcome: FileUploadOutcome; record?: BrowserFieldWriteMeta }> {
  const label = await readFileFieldLabel(target.webContents, fillId);
  const outcome = await uploadFileInput(
    target.webContents, fillId, target.origin, picker, registeredPaths,
  );
  if (outcome.cancelled) return { outcome };
  const elementType: BrowserFieldWriteRecord["elementType"] = "input";
  return { outcome, record: {
    elementType, label, valueBefore: "", valueAfter: outcome.filenames.join("、"),
  } };
}

function buildFileLabelScript(fillId: string): string {
  return `(() => {
  ${ELEMENT_HELPERS_SCRIPT}
  ${FIELD_LABEL_SCRIPT}
  const el = findEl(${JSON.stringify(fillId)});
  return el ? fieldLabel(el) || labelText(el.getAttribute('name')) : '';
})();`;
}
