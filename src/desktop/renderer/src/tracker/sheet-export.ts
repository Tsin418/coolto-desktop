/** Writes every application to a file the user chooses. */
import { ref } from "vue";

import type { ApplicationRecord } from "@desktop/types";
import { sheetExport } from "../../../../tracker/sheet/export-rows";
import { ipcErrorText } from "../app/ipc-error-text";
import { localeCode, translate, translateFormat } from "../i18n/locale";
import { desktopApi } from "../lib/desktop-api";

/** What came of the last export, until it is dismissed. */
export const sheetExported = ref<{ text: string; failed?: true }>();
let running = false;

export async function exportApplications(applications: readonly ApplicationRecord[]): Promise<void> {
  if (running) return;
  running = true;
  sheetExported.value = undefined;
  try {
    const [overview, assets] = await Promise.all([desktopApi.tracker.overview(), desktopApi.jobAssets.get()]);
    const places = new Map(assets.jds.flatMap((jd) => jd.location ? [[jd.id, jd.location] as const] : []));
    const content = sheetExport({ applications, ...overview, places }, localeCode() !== "zh-CN");
    const saved = await desktopApi.applications.saveSheet(content);
    if (saved) {
      sheetExported.value = { text: translateFormat("已导出 {count} 条投递到 {file}", { count: applications.length, file: saved.fileName }) };
    }
  } catch (cause) {
    sheetExported.value = { text: ipcErrorText(cause, translate("导出没有成功，请换一个位置再试")), failed: true };
  } finally {
    running = false;
  }
}
