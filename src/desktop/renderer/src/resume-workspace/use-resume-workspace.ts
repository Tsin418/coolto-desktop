import { ref } from "vue";
import type { ResumeDraftDetail, ResumeDraftRestoreInput } from "@desktop/types";
import type { ResumeDraftSummary } from "../../../../resume/draft/types";
import { desktopApi } from "../lib/desktop-api";
import { resumeErrorMessage } from "./resume-error-message";
import { useResumeDelivery } from "./use-resume-delivery";
import { useResumeEditQueue } from "./use-resume-edit-queue";
import { useResumeLineSpacing } from "./use-resume-line-spacing";
export function useResumeWorkspace() {
  const drafts = ref<ResumeDraftSummary[]>([]);
  const activeDraft = ref<ResumeDraftDetail>();
  const busy = ref(false);
  const error = ref<string>();
  const localSaveState = ref<"idle" | "dirty" | "saving" | "saved" | "error">(
    "idle",
  );
  const edits = useResumeEditQueue({
    activeDraft,
    error,
    localSaveState,
    reloadDrafts: loadDrafts,
    errorMessage: resumeErrorMessage,
  });
  const flushPendingEdits = edits.flush;
  const lineSpacing = useResumeLineSpacing({
    activeDraft,
    error,
    localSaveState,
    flushTextEdits: flushPendingEdits,
    showChanged: edits.showChanged,
    reloadDrafts: loadDrafts,
  });
  const { clear: clearDelivery, ...delivery } = useResumeDelivery({
    activeDraft,
    error,
    flush: async () => {
      await lineSpacing.flush();
      return flushPendingEdits();
    },
    showChanged: edits.showChanged,
    holdTextEdits: edits.waitFor,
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
      error.value = resumeErrorMessage(cause);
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
      error.value = resumeErrorMessage(cause);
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
      error.value = resumeErrorMessage(cause);
    } finally {
      busy.value = false;
    }
  }
  function clear(): void {
    lineSpacing.clear();
    edits.reset();
    drafts.value = [];
    activeDraft.value = undefined;
    error.value = undefined;
    clearDelivery();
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
    ...delivery,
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
    clear,
    markLocalSaveFailed,
    markLocalSaving,
  };
}
