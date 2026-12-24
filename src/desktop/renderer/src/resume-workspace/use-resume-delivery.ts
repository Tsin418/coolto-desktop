import { ref, type Ref } from "vue";
import type { ResumeDraftDetail } from "@desktop/types";
import { resumeErrorMessage } from "./resume-error-message";
import { translate, translateFormat } from "../i18n/locale";
import { desktopApi } from "../lib/desktop-api";

const REMEASURED = "应用更新后排版有细微变化，已重新测量这份简历，内容没有改动。请看一下预览，再导出一次。";

interface Options {
  activeDraft: Ref<ResumeDraftDetail | undefined>;
  error: Ref<string | undefined>;
  /** Writes pending edits first; false when one of them was refused. */
  flush(): Promise<boolean>;
  /** Shows what a save returns, with the text typed meanwhile. */
  showChanged(answer: Promise<ResumeDraftDetail>): Promise<boolean>;
  /** The host takes one change of a draft at a time: text edits are sent after this one. */
  holdTextEdits(until: Promise<unknown>): void;
  reloadDrafts(): Promise<void>;
}

/** Save to the library and PDF export of the draft on screen, both from its frozen revision. */
export function useResumeDelivery(options: Options) {
  const exporting = ref(false);
  const exportMessage = ref("");
  /** Drafts that were written to a file since the app started. */
  const exportedDrafts = ref<string[]>([]);
  const savingToLibrary = ref(false);
  const saveMessage = ref("");
  const timers: Partial<Record<"save" | "export", ReturnType<typeof setTimeout>>> = {};

  async function deliver(action: "save" | "export"): Promise<void> {
    if (!await options.flush()) return;
    const draft = options.activeDraft.value;
    if (!draft || (action === "save" ? savingToLibrary : exporting).value) return;
    await (action === "save" ? save : exportPdf)(draft);
  }

  async function exportPdf(draft: ResumeDraftDetail): Promise<void> {
    exporting.value = true;
    options.error.value = undefined;
    exportMessage.value = "";
    try {
      const sent = desktopApi.resumeDrafts.exportPdf(deliveryInput(draft));
      options.holdTextEdits(sent);
      const result = await sent;
      if (result.status === "exported") {
        exportedDrafts.value = [...exportedDrafts.value, draft.artifactId];
        show(exportMessage, "export", translateFormat("已导出到 {file}", { file: result.filename }));
      } else if (result.status === "remeasured") {
        options.activeDraft.value = await desktopApi.resumeDrafts.get(draft.artifactId);
        await options.reloadDrafts();
        options.error.value = REMEASURED;
      }
    } catch (cause: unknown) {
      options.error.value = resumeErrorMessage(cause);
    } finally {
      exporting.value = false;
    }
  }

  async function save(draft: ResumeDraftDetail): Promise<void> {
    savingToLibrary.value = true;
    options.error.value = undefined;
    saveMessage.value = "";
    try {
      await options.showChanged(desktopApi.resumeDrafts.save(deliveryInput(draft)));
      await options.reloadDrafts();
      show(saveMessage, "save", translate("已保存到简历库"));
    } catch (cause: unknown) {
      options.error.value = resumeErrorMessage(cause);
    } finally {
      savingToLibrary.value = false;
    }
  }

  function show(target: Ref<string>, key: "save" | "export", message: string): void {
    target.value = message;
    clearTimeout(timers[key]);
    timers[key] = setTimeout(() => { target.value = ""; }, 4000);
  }

  function clear(): void {
    exporting.value = false;
    exportMessage.value = "";
    savingToLibrary.value = false;
    saveMessage.value = "";
  }

  return {
    exporting, exportMessage, exportedDrafts, savingToLibrary, saveMessage,
    clear,
    exportActiveDraft: () => deliver("export"),
    saveActiveDraft: () => deliver("save"),
  };
}

/**
 * Plain copies: a reactive object cannot cross IPC. What a usable resume still lacks is written on
 * the preview, so the click counts for the reasons on screen; the host checks that they are current.
 */
function deliveryInput(draft: ResumeDraftDetail) {
  const manifest = draft.deliveryManifest;
  const shortfalls = manifest?.shortfalls ? [...manifest.shortfalls] : undefined;
  return {
    artifactId: draft.artifactId,
    expectedRevision: draft.revision,
    ...(manifest ? { deliveryManifest: {
      consumer: manifest.consumer, candidateId: manifest.candidateId,
      revision: manifest.revision, observedRevision: manifest.observedRevision,
      sourceFingerprint: manifest.sourceFingerprint,
      structureHash: manifest.structureHash, compileHash: manifest.compileHash,
      ...(shortfalls ? { shortfalls } : {}),
    } } : {}),
    ...(shortfalls ? { confirmedShortfalls: [...shortfalls] } : {}),
  };
}
