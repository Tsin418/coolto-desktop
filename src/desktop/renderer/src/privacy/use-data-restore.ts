import { computed, onBeforeUnmount, ref } from "vue";

import type {
  DataRestoreDesktopApi, RestoreCount, RestoreFileView, RestorePreview,
} from "@desktop/types";
import { translateSentences } from "../i18n/host-sentences.js";
import { translate, translateFormat } from "../i18n/locale.js";
import { ipcErrorText } from "../app/ipc-error-text.js";
import { openForms } from "../app/open-forms.js";
import { waitForWork } from "../app/running-work.js";
import { restorableCount } from "./data-restore-view.js";

/** Choose a file, enter its passphrase, see what it holds, confirm. */
export function useDataRestore(api: DataRestoreDesktopApi) {
  const file = ref<RestoreFileView>();
  const preview = ref<RestorePreview>();
  const result = ref<RestoreCount[]>();
  const busy = ref<"choose" | "open" | "apply">();
  const error = ref<string>();
  /** Something was restored, so every page shows what was there before until it loads again. */
  const changed = ref(false);
  const nothingNew = computed(() => preview.value !== undefined && restorableCount(preview.value.counts) === 0);

  async function run(step: NonNullable<typeof busy.value>, task: () => Promise<void>, fallback: string): Promise<void> {
    if (busy.value) return;
    busy.value = step;
    error.value = undefined;
    try {
      await task();
    } catch (cause: unknown) {
      error.value = ipcErrorText(cause, fallback);
    } finally {
      busy.value = undefined;
    }
  }

  const choose = (): Promise<void> => run("choose", async () => {
    const chosen = await api.choose();
    if (!chosen) return;
    file.value = chosen;
    preview.value = undefined;
    if (chosen.noPassphrase) preview.value = await api.open({ restoreId: chosen.restoreId, passphrase: "" });
  }, "无法读取这个文件，请重试");

  const open = (passphrase: string): Promise<void> => run("open", async () => {
    if (!file.value) throw new Error("请先选择导出文件");
    if (!passphrase) throw new Error("请输入导出密码");
    preview.value = await api.open({ restoreId: file.value.restoreId, passphrase });
  }, "无法打开导出文件，请重试");

  const apply = (): Promise<void> => run("apply", async () => {
    if (!preview.value) return;
    // The page loads again afterwards: work it is doing, or text in a dialog behind this one, would be cut off.
    const wait = waitForWork();
    if (wait) throw new Error(wait);
    const forms = openForms.titles().join(translate("、"));
    if (forms) throw new Error(translateFormat("“{forms}”里填写的内容还没有保存，请先保存或关掉它，再恢复。", { forms }));
    const { counts, incomplete } = await api.apply(preview.value.restoreId);
    changed.value = true;
    if (incomplete) error.value = translateSentences(incomplete);
    else result.value = counts;
  }, "恢复没有完成，请重试");

  // The decrypted content must not wait in memory for a dialog that is gone.
  onBeforeUnmount(() => {
    if (file.value && !result.value) void api.cancel(file.value.restoreId).catch(() => undefined);
  });

  return { apply, busy, changed, choose, error, file, nothingNew, open, preview, result };
}
