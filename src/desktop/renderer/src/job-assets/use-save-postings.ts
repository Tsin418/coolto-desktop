import { ref } from "vue";

import type { PostingPart } from "../../../../jd/several-postings.js";
import { ipcErrorText } from "../app/ipc-error-text.js";
import { translateFormat } from "../i18n/locale.js";
import { announceSaved } from "../lib/announce-saved.js";
import { desktopApi } from "../lib/desktop-api.js";
import { jdFormOfPart, toJdFormInput } from "./jd-form.js";

/** Saves every job of a pasted text; one that is saved already is left alone, so a retry adds no double. */
export function useSavePostings() {
  const saving = ref(false);
  const result = ref<string>();

  async function save(parts: readonly PostingPart[]): Promise<{ saved: number; failed: number }> {
    let saved = 0;
    let known = 0;
    const failures: unknown[] = [];
    if (saving.value) return { saved, failed: 1 };
    saving.value = true;
    result.value = undefined;
    // Two entries of one list may share a name, as one role in two cities does; they are two jobs.
    const mine = new Set<string>();
    for (const part of parts) {
      try {
        const input = toJdFormInput(jdFormOfPart(part, part.sourceUrl ?? ""));
        const proposal = await desktopApi.jobAssets.prepareJdCreate({ ...input, sourceKind: part.sourceUrl ? "imported" : "pasted" });
        if (proposal.duplicate && !mine.has(proposal.duplicate.jdId)) { known += 1; continue; }
        mine.add((await desktopApi.jobAssets.executeJdProposal(proposal.id)).jdId);
        saved += 1;
      } catch (cause) { failures.push(cause); }
    }
    saving.value = false;
    if (saved) announceSaved();
    result.value = [
      saved ? translateFormat("已存 {count} 个岗位", { count: saved }) : "",
      known ? translateFormat("{count} 个之前存过", { count: known }) : "",
      failures.length ? translateFormat("{count} 个没存成：{reason}", { count: failures.length, reason: ipcErrorText(failures[0], "岗位操作失败") }) : "",
    ].filter(Boolean).join(" · ");
    return { saved, failed: failures.length };
  }

  return { saving, result, save };
}
