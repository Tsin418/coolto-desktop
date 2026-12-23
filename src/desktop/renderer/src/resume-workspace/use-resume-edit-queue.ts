import type { Ref } from "vue";
import type { ResumeDraftDetail, ResumeDraftEditInput } from "@desktop/types";
import { desktopApi } from "../lib/desktop-api";

type LocalSaveState = "idle" | "dirty" | "saving" | "saved" | "error";

/**
 * Serialized text edits of resume drafts: debounced autosaves, blur commits
 * and the record of edits the host refused. A refused edit blocks export /
 * save only while its draft is still the one on screen; reloading that draft
 * from the host (open, restore, accept/reject) forgets it.
 */
export function useResumeEditQueue(input: {
  activeDraft: Ref<ResumeDraftDetail | undefined>;
  error: Ref<string | undefined>;
  localSaveState: Ref<LocalSaveState>;
  reloadDrafts: () => Promise<void>;
  errorMessage: (cause: unknown) => string;
}) {
  let editQueue = Promise.resolve();
  const pendingEdits = new Map<string, ResumeDraftEditInput>();
  const autosaveTimers = new Map<string, ReturnType<typeof setTimeout>>();
  const editFailures = new Map<string, string>();
  const queuedByArtifact = new Map<string, number>();
  let received = 0;
  let hostBusy: Promise<void> = Promise.resolve();

  async function edit(value: ResumeDraftEditInput): Promise<void> {
    const key = editKey(value);
    received += 1;
    clearEditTimer(key);
    pendingEdits.delete(key);
    await enqueueEdit({ ...value, createCheckpoint: true }, true);
  }

  function autosave(value: ResumeDraftEditInput): void {
    const key = editKey(value);
    received += 1;
    pendingEdits.set(key, { ...value, createCheckpoint: false });
    clearEditTimer(key);
    input.localSaveState.value = "dirty";
    autosaveTimers.set(key, setTimeout(() => {
      autosaveTimers.delete(key);
      const pending = pendingEdits.get(key);
      pendingEdits.delete(key);
      if (pending) void enqueueEdit(pending, false);
    }, 900));
  }

  async function flush(): Promise<boolean> {
    const pending = [...pendingEdits.values()];
    pendingEdits.clear();
    autosaveTimers.forEach(clearTimeout);
    autosaveTimers.clear();
    for (const value of pending) {
      await enqueueEdit({ ...value, createCheckpoint: true }, true);
    }
    await editQueue;
    const failure = activeFailures()[0];
    if (failure !== undefined) {
      // A refused edit is still on screen: say so instead of doing nothing.
      input.error.value ||= failure;
      input.localSaveState.value = "error";
    }
    return input.localSaveState.value !== "error" && failure === undefined;
  }

  async function enqueueEdit(
    value: ResumeDraftEditInput,
    refreshView: boolean,
  ): Promise<void> {
    const key = editKey(value);
    const artifactId = value.artifactId;
    queuedByArtifact.set(artifactId, (queuedByArtifact.get(artifactId) ?? 0) + 1);
    editQueue = editQueue.then(async () => {
      // The host refuses a second change of a draft while one is being worked out.
      await hostBusy;
      input.localSaveState.value = "saving";
      input.error.value = undefined;
      try {
        const saved = await desktopApi.resumeDrafts.edit(value);
        editFailures.delete(key);
        if (refreshView) {
          // A late result must not replace another draft, nor redraw text
          // the user is still typing into the same draft.
          if (isActive(artifactId) && !hasLaterEdits(artifactId)) {
            input.activeDraft.value = saved;
          }
          await input.reloadDrafts();
        }
      } catch (cause: unknown) {
        input.error.value = input.errorMessage(cause);
        editFailures.set(key, input.error.value);
      } finally {
        const left = (queuedByArtifact.get(artifactId) ?? 1) - 1;
        if (left > 0) queuedByArtifact.set(artifactId, left);
        else queuedByArtifact.delete(artifactId);
        input.localSaveState.value = activeFailures().length ? "error" : "saved";
      }
    });
    await editQueue;
  }

  function hasPending(): boolean {
    return pendingEdits.size > 0;
  }

  /** Text edits are sent only after this change of the draft has been answered. */
  function waitFor(operation: Promise<unknown>): void {
    hostBusy = operation.then(() => undefined, () => undefined);
  }

  /**
   * Shows the draft that a change of layout or a save to the library returns. The host answers
   * without the text typed meanwhile, and the page is redrawn from what is shown: that text is
   * saved first and the draft that has both is shown. False: the host refused a typed text, which
   * stays on screen with its message, as after any other edit.
   */
  async function showChanged(operation: Promise<ResumeDraftDetail>): Promise<boolean> {
    const typedBefore = received;
    waitFor(operation);
    const changed = await operation;
    if (received === typedBefore) {
      input.activeDraft.value = changed;
      return true;
    }
    for (let round = 0, typed = -1; round < 3 && typed !== received; round += 1) {
      typed = received;
      if (!await flush()) return false;
      input.activeDraft.value = await desktopApi.resumeDrafts.get(changed.artifactId);
    }
    return true;
  }

  function forgetFailures(artifactId: string): void {
    for (const key of [...editFailures.keys()]) {
      if (key.startsWith(`${artifactId}:`)) editFailures.delete(key);
    }
  }

  function reset(): void {
    pendingEdits.clear();
    autosaveTimers.forEach(clearTimeout);
    autosaveTimers.clear();
    editFailures.clear();
  }

  function activeFailures(): string[] {
    const artifactId = input.activeDraft.value?.artifactId;
    if (!artifactId) return [...editFailures.values()];
    return [...editFailures.entries()]
      .filter(([key]) => key.startsWith(`${artifactId}:`))
      .map(([, message]) => message);
  }

  function isActive(artifactId: string): boolean {
    return input.activeDraft.value?.artifactId === artifactId;
  }

  function hasLaterEdits(artifactId: string): boolean {
    if ((queuedByArtifact.get(artifactId) ?? 0) > 1) return true;
    return [...pendingEdits.values()].some((item) => item.artifactId === artifactId);
  }

  function clearEditTimer(key: string): void {
    const timer = autosaveTimers.get(key);
    if (timer) clearTimeout(timer);
    autosaveTimers.delete(key);
  }

  return { autosave, edit, flush, forgetFailures, hasPending, reset, showChanged, waitFor };
}

function editKey(input: ResumeDraftEditInput): string {
  const targetId = input.target.type === "bullet"
    ? input.target.bulletId
    : input.target.itemId;
  return `${input.artifactId}:${input.target.type}:${targetId}`;
}
