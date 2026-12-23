import type { WebContents } from "electron";

import { executeInSameOriginFrames } from "./browser-frame-execution.js";

export interface LiveFieldValue { fillId: string; currentValue: string; valueHash: string; name: string }

const FIND = (fillId: string) =>
  `Array.from(document.querySelectorAll('[data-fill-id]')).find((item) => item.getAttribute('data-fill-id') === ${JSON.stringify(fillId)})`;

export async function readCheckableState(contents: WebContents, fillId: string): Promise<boolean | null> {
  const executions = await executeInSameOriginFrames<boolean | null>(contents, `(() => {
    const el = ${FIND(fillId)};
    return el && (el.type === 'checkbox' || el.type === 'radio') ? !!el.checked : null;
  })()`);
  return executions.find((item) => typeof item.value === "boolean")?.value ?? null;
}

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

export async function readLiveFieldValues(contents: WebContents): Promise<LiveFieldValue[]> {
  const executions = await executeInSameOriginFrames<{ fillId: string; name: string; value: string }[]>(
    contents, `(() => Array.from(document.querySelectorAll('[data-fill-id]')).map((el) => {
      const value = (el.type === 'checkbox' || el.type === 'radio') ? (el.checked ? '选中' : '未选中')
        : 'value' in el ? String(el.value || '') : el.isContentEditable ? String(el.innerText || '') : '';
      return { fillId: el.getAttribute('data-fill-id') || '', name: el.getAttribute('name') || '', value };
    }))()`,
  );
  const values = executions.flatMap((execution) => Array.isArray(execution.value) ? execution.value : []);
  return Promise.all(values.map(async ({ fillId, name, value }) => {
    const digest = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
    return { fillId, name, currentValue: value.slice(0, 500),
      valueHash: `${value.length}:${Buffer.from(digest).toString("hex")}` };
  }));
}
