import { ref } from "vue";
import type { ResumeDraftDetail, ResumeDraftRestoreInput } from "@desktop/types";
import type { ResumeDraftSummary } from "../../../../resume/draft/types";
import { desktopApi } from "../lib/desktop-api";
import { translate, translateFormat } from "../i18n/locale";
import { desktopErrorMessage } from "../chat/desktop-error-message";
import { useResumeEditQueue } from "./use-resume-edit-queue";
import { useResumeLineSpacing } from "./use-resume-line-spacing";
export function useResumeWorkspace() {
  const drafts = ref<ResumeDraftSummary[]>([]);
  const activeDraft = ref<ResumeDraftDetail>();
  const busy = ref(false);
  const error = ref<string>();
  const exporting = ref(false);
  const exportMessage = ref("");
  const savingToLibrary = ref(false);
  const saveMessage = ref("");
  const localSaveState = ref<"idle" | "dirty" | "saving" | "saved" | "error">(
    "idle",
  );
  let exportMessageTimer: ReturnType<typeof setTimeout> | undefined;
  let saveMessageTimer: ReturnType<typeof setTimeout> | undefined;
  const edits = useResumeEditQueue({
    activeDraft,
    error,
    localSaveState,
    reloadDrafts: loadDrafts,
    errorMessage,
  });
  const flushPendingEdits = edits.flush;
  const lineSpacing = useResumeLineSpacing({
    activeDraft,
    error,
    localSaveState,
    flushTextEdits: flushPendingEdits,
    reloadDrafts: loadDrafts,
  });
  async function loadDrafts(): Promise<void> {
    drafts.value = await desktopApi.resumeDrafts.list();
  }
  async function openDraft(artifactId: string): Promise<ResumeDraftDetail | undefined> {
    await lineSpacing.flush();
    // A refused autosave (e.g. a pending AI change) must not hide the draft.
    const flushed = !edits.hasPending() || await flushPendingEdits();
    busy.value = true;
    if (flushed) error.value = undefined;
    try {
      showLoaded(await desktopApi.resumeDrafts.get(artifactId));
      await loadDrafts();
      return activeDraft.value;
    } catch (cause: unknown) {
      error.value = errorMessage(cause);
    } finally {
      busy.value = false;
    }
    return undefined;
  }
  async function refreshActive(): Promise<void> {
    if (activeDraft.value) {
      await openDraft(activeDraft.value.artifactId);
    } else {
      await loadDrafts();
    }
  }
  async function restore(input: ResumeDraftRestoreInput): Promise<void> {
    busy.value = true;
    error.value = undefined;
    try {
      showLoaded(await desktopApi.resumeDrafts.restore(input));
      await loadDrafts();
    } catch (cause: unknown) {
      error.value = errorMessage(cause);
    } finally {
      busy.value = false;
    }
  }
  async function resolvePending(decision: "accept" | "reject"): Promise<void> {
    const draft = activeDraft.value;
    if (!draft) return;
    busy.value = true;
    error.value = undefined;
    try {
      showLoaded(await desktopApi.resumeDrafts[decision](draft.artifactId));
      await loadDrafts();
    } catch (cause: unknown) {
      error.value = errorMessage(cause);
    } finally {
      busy.value = false;
    }
  }
  async function exportActiveDraft(): Promise<void> {
    await lineSpacing.flush();
    if (!await flushPendingEdits()) return;
    const draft = activeDraft.value;
    if (!draft || exporting.value) return;
    exporting.value = true;
    error.value = undefined;
    exportMessage.value = "";
    try {
      const result = await desktopApi.resumeDrafts.exportPdf({
        artifactId: draft.artifactId,
        expectedRevision: draft.revision,
        ...(draft.deliveryManifest ? { deliveryManifest: { consumer: draft.deliveryManifest.consumer, candidateId: draft.deliveryManifest.candidateId, revision: draft.deliveryManifest.revision, observedRevision: draft.deliveryManifest.observedRevision, sourceFingerprint: draft.deliveryManifest.sourceFingerprint, structureHash: draft.deliveryManifest.structureHash, compileHash: draft.deliveryManifest.compileHash } } : {}),
      });
      if (result.status === "exported") {
        exportMessage.value = translateFormat("已导出到 {file}", { file: result.filename });
        if (exportMessageTimer) clearTimeout(exportMessageTimer);
        exportMessageTimer = setTimeout(() => { exportMessage.value = ""; }, 4000);
      }
    } catch (cause: unknown) {
      error.value = errorMessage(cause);
    } finally {
      exporting.value = false;
    }
  }
  async function saveActiveDraft(): Promise<void> {
    await lineSpacing.flush();
    if (!await flushPendingEdits()) return;
    const draft = activeDraft.value;
    if (!draft || savingToLibrary.value) return;
    savingToLibrary.value = true;
    error.value = undefined;
    saveMessage.value = "";
    try {
      activeDraft.value = await desktopApi.resumeDrafts.save({
        artifactId: draft.artifactId,
        expectedRevision: draft.revision,
        ...(draft.deliveryManifest ? { deliveryManifest: { consumer: draft.deliveryManifest.consumer, candidateId: draft.deliveryManifest.candidateId, revision: draft.deliveryManifest.revision, observedRevision: draft.deliveryManifest.observedRevision, sourceFingerprint: draft.deliveryManifest.sourceFingerprint, structureHash: draft.deliveryManifest.structureHash, compileHash: draft.deliveryManifest.compileHash } } : {}),
      });
      await loadDrafts();
      saveMessage.value = translate("已保存到简历库");
      if (saveMessageTimer) clearTimeout(saveMessageTimer);
      saveMessageTimer = setTimeout(() => { saveMessage.value = ""; }, 4000);
    } catch (cause: unknown) {
      error.value = errorMessage(cause);
    } finally {
      savingToLibrary.value = false;
    }
  }

  function clear(): void {
    lineSpacing.clear();
    edits.reset();
    drafts.value = [];
    activeDraft.value = undefined;
    error.value = undefined;
    exporting.value = false;
    exportMessage.value = "";
    savingToLibrary.value = false;
    saveMessage.value = "";
    localSaveState.value = "idle";
  }
  /** The host's copy is on screen now: earlier refused edits of it are gone. */
  function showLoaded(draft: ResumeDraftDetail): void {
    activeDraft.value = draft;
    edits.forgetFailures(draft.artifactId);
    localSaveState.value = "saved";
  }
  function markLocalSaveFailed(message: string): void { error.value = message; localSaveState.value = "error"; }
  function markLocalSaving(replacePreview = false): void {
    if (replacePreview) activeDraft.value = undefined;
    error.value = undefined;
    localSaveState.value = "saving";
  }
  return {
    drafts,
    activeDraft,
    busy,
    error,
    exporting,
    exportMessage,
    savingToLibrary,
    saveMessage,
    lineSpacing,
    localSaveState,
    loadDrafts,
    openDraft,
    refreshActive,
    edit: edits.edit,
    autosave: edits.autosave,
    flushPendingEdits,
    restore,
    resolvePending,
    exportActiveDraft,
    saveActiveDraft,
    clear,
    markLocalSaveFailed,
    markLocalSaving,
  };
}
function errorMessage(error: unknown): string { return desktopErrorMessage(error); }
