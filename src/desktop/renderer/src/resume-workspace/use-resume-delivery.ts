import { ref, type Ref } from "vue";
import type { ResumeDraftDetail } from "@desktop/types";
import type { ResumeShortfallCode } from
  "../../../../resume/workspace/below-standard-delivery";
import { resumeErrorMessage } from "./resume-error-message";
import { translate, translateFormat } from "../i18n/locale";
import { desktopApi } from "../lib/desktop-api";

/** What the user is asked to confirm before a below-standard resume leaves the draft. */
export interface ResumeDeliveryConfirmation {
  action: "save" | "export";
  artifactId: string;
  shortfalls: readonly ResumeShortfallCode[];
  revision: number;
  /** Saving updates a resume that is already in the library. */
  replaces: boolean;
}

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
  const confirmation = ref<ResumeDeliveryConfirmation>();
  const timers: Partial<Record<"save" | "export", ReturnType<typeof setTimeout>>> = {};

  async function deliver(
    action: "save" | "export",
    confirmed?: ResumeDeliveryConfirmation,
  ): Promise<void> {
    if (!await options.flush()) return;
    const draft = options.activeDraft.value;
    if (!draft || (action === "save" ? savingToLibrary : exporting).value) return;
    const shortfalls = draft.deliveryManifest?.shortfalls;
    // The yes counts for this draft, this revision and these reasons only.
    if (shortfalls && (confirmed?.artifactId !== draft.artifactId ||
      confirmed.revision !== draft.revision ||
      confirmed.shortfalls.join() !== shortfalls.join())) {
      confirmation.value = {
        action, artifactId: draft.artifactId, revision: draft.revision,
        shortfalls: [...shortfalls],
        replaces: action === "save" && Boolean(draft.cloudResumeId),
      };
      return;
    }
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

  async function confirmDelivery(): Promise<void> {
    const confirmed = confirmation.value;
    confirmation.value = undefined;
    if (confirmed) await deliver(confirmed.action, confirmed);
  }

  function cancelDelivery(): void {
    confirmation.value = undefined;
  }

  function clear(): void {
    confirmation.value = undefined;
    exporting.value = false;
    exportMessage.value = "";
    savingToLibrary.value = false;
    saveMessage.value = "";
  }

  return {
    exporting, exportMessage, exportedDrafts, savingToLibrary, saveMessage,
    deliveryConfirmation: confirmation, confirmDelivery, cancelDelivery, clear,
    exportActiveDraft: () => deliver("export"),
    saveActiveDraft: () => deliver("save"),
  };
}

/** Plain copies: a reactive object cannot cross IPC. */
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
