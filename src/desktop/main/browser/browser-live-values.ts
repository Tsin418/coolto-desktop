import type { WebContents } from "electron";

import { executeInSameOriginFrames } from "./browser-frame-execution.js";

const FIND = (fillId: string) =>
  `Array.from(document.querySelectorAll('[data-fill-id]')).find((item) => item.getAttribute('data-fill-id') === ${JSON.stringify(fillId)})`;

/** The whole text of a field, so that a rejected change can be undone. */
export async function readExactFieldValue(contents: WebContents, fillId: string): Promise<string | null> {
  try {
    const executions = await executeInSameOriginFrames<string | null>(contents, `(() => {
      const el = ${FIND(fillId)};
      return el && 'value' in el ? String(el.value || '')
        : el?.isContentEditable ? String(el.innerText || '') : null;
    })()`);
    return executions.find((item) => typeof item.value === "string")?.value ?? null;
  } catch { return null; }
}
