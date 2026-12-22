import { ref } from "vue";

import type {
  MaterialApi,
  MaterialDeleteImpact,
  MaterialSelectedFileMetadata,
  MaterialView,
} from "@desktop/types/material";
import { ipcErrorText } from "../app/ipc-error-text";
import { translate, translateFormat } from "../i18n/locale";

type PickedFiles = () => Promise<MaterialSelectedFileMetadata[]>;

/** Everything the library does to materials; the view only lists and shows them. */
export function useMaterialActions(library: {
  api: () => MaterialApi | undefined;
  selected: () => MaterialView | undefined;
  /** Reads the list again and selects the given material, or the first one. */
  reload: (materialId?: string) => Promise<void>;
  closed: () => void;
}) {
  const busy = ref(false);
  const error = ref<string>();
  const notice = ref<string>();
  const impact = ref<MaterialDeleteImpact>();
  /** Materials whose text this page asked to recognize; that can take minutes and blocks nothing. */
  const recognizing = ref<string[]>([]);

  async function run(work: (api: MaterialApi) => Promise<void>): Promise<void> {
    const api = library.api();
    if (!api || busy.value) return;
    busy.value = true;
    error.value = undefined;
    notice.value = undefined;
    try {
      await work(api);
    } catch (cause) {
      error.value = ipcErrorText(cause);
    } finally {
      busy.value = false;
    }
  }

  function chooseFiles(): Promise<void> {
    return importFrom((api) => [() => api.select()]);
  }

  function dropFiles(files: readonly File[]): Promise<void> {
    if (!files.length) return Promise.resolve();
    return importFrom((api) => files.map((file) => () => api.selectFile(file)));
  }

  /** One file that cannot be read does not stop the others. */
  function importFrom(sources: (api: MaterialApi) => PickedFiles[]): Promise<void> {
    return run(async (api) => {
      const failures: string[] = [];
      const repeated: string[] = [];
      let last: string | undefined;
      const add = async (file: MaterialSelectedFileMetadata): Promise<void> => {
        const view = await api.import({ fileId: file.id, title: file.filename });
        last = view.materialId;
        if (view.duplicate) repeated.push(file.filename);
      };
      for (const pick of sources(api)) {
        try {
          for (const file of await pick()) {
            await add(file).catch((cause: unknown) => { failures.push(failureText(file.filename, cause)); });
          }
        } catch (cause) {
          failures.push(ipcErrorText(cause));
        }
      }
      if (last) await library.reload(last);
      if (failures.length) error.value = failures.join("\n");
      if (repeated.length) notice.value = repeatedText(repeated);
    });
  }

  function recognize(): void {
    const api = library.api();
    const materialId = library.selected()?.materialId;
    if (!api || !materialId || recognizing.value.includes(materialId)) return;
    error.value = undefined;
    recognizing.value = [...recognizing.value, materialId];
    // A failure is stored with the material and shown there.
    void api.processOcr(materialId).then(() => undefined, () => undefined).finally(() => {
      recognizing.value = recognizing.value.filter((id) => id !== materialId);
      return library.reload();
    });
  }

  function confirmText(text?: string): Promise<void> {
    return run(async (api) => {
      const material = library.selected();
      if (!material) return;
      await api.confirmOcr(material.materialId, text);
      await library.reload();
    });
  }

  function askDelete(): Promise<void> {
    return run(async (api) => {
      const material = library.selected();
      if (material) impact.value = await api.previewDelete(material.materialId);
    });
  }

  async function cancelDelete(): Promise<void> {
    const token = impact.value?.confirmationToken;
    impact.value = undefined;
    if (token) await library.api()?.cancelDelete(token).catch(() => undefined);
  }

  async function confirmDelete(): Promise<void> {
    const token = impact.value?.confirmationToken;
    if (!token) return;
    await run(async (api) => {
      await api.confirmDelete(token);
      library.closed();
      await library.reload();
    });
    // A token works once: after a failure the question is asked again.
    impact.value = undefined;
  }

  function exportPackage(): Promise<void> {
    return run(async (api) => {
      const receipt = await api.exportPackage();
      if (receipt) notice.value = translateFormat("已导出 {count} 份材料", { count: receipt.recordCount });
    });
  }

  function restorePackage(): Promise<void> {
    return run(async (api) => {
      const count = await api.restorePackage();
      if (count === null) return;
      await library.reload();
      notice.value = translateFormat("已恢复 {count} 份材料", { count });
    });
  }

  return {
    askDelete, busy, cancelDelete, chooseFiles, confirmDelete, confirmText, dropFiles, error,
    exportPackage, impact, notice, recognize, recognizing, restorePackage,
  };
}

function failureText(filename: string, cause: unknown): string {
  const text = ipcErrorText(cause, "导入失败，请重试");
  return text.includes(filename) ? text : translateFormat("“{name}”：{reason}", { name: filename, reason: text });
}

function repeatedText(names: readonly string[]): string {
  return names.length === 1
    ? translateFormat("“{name}”已在材料库中，没有重复添加", { name: names[0]! })
    : `${translate("这些文件已在材料库中，没有重复添加：")}${names.join("; ")}`;
}
