import { computed, ref, type Ref } from "vue";

import type { ApplicationReferenceOptions } from "@desktop/types";
import { ipcErrorText } from "../app/ipc-error-text";
import { useJdMaintenance } from "../job-assets/use-jd-maintenance";
import { desktopApi } from "../lib/desktop-api";
import type { ApplicationFormModel } from "./application-form";

/** Adding the job or the resume file an application needs without leaving its form. */
export function useApplicationFormAssets(
  form: Ref<ApplicationFormModel>,
  references: () => ApplicationReferenceOptions,
  changed: () => void,
) {
  const added = ref<NonNullable<ApplicationReferenceOptions["files"]>>([]);
  const adding = ref(false);
  const error = ref<string>();

  /** The stored list, plus a file just added until that list has been read again. */
  const available = computed<ApplicationReferenceOptions>(() => {
    const files = references().files ?? [];
    return {
      ...references(),
      files: [...files, ...added.value.filter((file) => !files.some(({ id }) => id === file.id))],
    };
  });

  const jd = useJdMaintenance({
    load: async () => changed(),
    show: (jdId) => { form.value.jdId = jdId; },
    setError: (message) => { error.value = message; },
  });

  async function addFile(): Promise<void> {
    if (adding.value) return;
    adding.value = true;
    error.value = undefined;
    try {
      const file = await desktopApi.deliveryResumeFiles.importFile();
      if (!file) return;
      added.value.push({ id: file.id, title: file.title, type: file.type });
      form.value.resumeId = "";
      form.value.resumeFileId = file.id;
      changed();
    } catch (cause) {
      error.value = ipcErrorText(cause, "添加文件失败");
    } finally {
      adding.value = false;
    }
  }

  return { addFile, adding, available, error, jd };
}
