import type { WebContents } from "electron";

import { ELEMENT_HELPERS_SCRIPT } from "./browser-element-scripts.js";
import { FIELD_LABEL_SCRIPT } from "./browser-field-label-script.js";
import { runPageScript } from "./browser-page-script.js";

const FALLBACK_LABEL = "文件附件";

/** What the page calls a file field; its input is usually hidden behind a styled button. */
export async function readFileFieldLabel(contents: WebContents, fillId: string): Promise<string> {
  const label = await runPageScript<unknown>(contents, buildFileLabelScript(fillId)).catch(() => "");
  return typeof label === "string" && label ? label.slice(0, 200) : FALLBACK_LABEL;
}

function buildFileLabelScript(fillId: string): string {
  return `(() => {
  ${ELEMENT_HELPERS_SCRIPT}
  ${FIELD_LABEL_SCRIPT}
  const el = findEl(${JSON.stringify(fillId)});
  return el ? fieldLabel(el) || labelText(el.getAttribute('name')) : '';
})();`;
}
