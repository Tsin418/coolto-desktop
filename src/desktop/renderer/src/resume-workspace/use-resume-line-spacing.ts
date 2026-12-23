import { resumeErrorMessage } from "./resume-error-message";
import { computed, ref, watch, type Ref } from "vue";

import type { ResumeDraftDetail } from "@desktop/types";
import {
  RESUME_LINE_SPACING_MAX_PERCENT,
  clampResumeLineSpacingPercent,
  resumeLineSpacingPercent,
} from "../../../../resume/layout-line-spacing";
import {
  clampResumeTextSizePercent,
  isEnlargedResumeLayout,
  maximumResumeTextSizePercent,
  resumeTextSizePercent,
} from "../../../../resume/layout-text-size";
import { desktopApi } from "../lib/desktop-api";

type LocalSaveState = "idle" | "dirty" | "saving" | "saved" | "error";

/** Line spacing and text size of the draft on screen: previewed at once, saved as one local revision. */
export function useResumeLineSpacing(input: {
  activeDraft: Ref<ResumeDraftDetail | undefined>;
  error: Ref<string | undefined>;
  localSaveState: Ref<LocalSaveState>;
  flushTextEdits: () => Promise<boolean>;
  /** Shows what the host answers, with the text typed meanwhile. False: that text was refused. */
  showChanged: (answer: Promise<ResumeDraftDetail>) => Promise<boolean>;
  reloadDrafts: () => Promise<void>;
}) {
  const percent = ref(100);
  const maximumPercent = ref(RESUME_LINE_SPACING_MAX_PERCENT);
  const textPercent = ref(100);
  const textMaximumPercent = ref(maximumResumeTextSizePercent(undefined));
  const textLimitPercent = computed(() =>
    maximumResumeTextSizePercent(input.activeDraft.value?.structure?.layout_template_id));
  const saving = ref(false);
  const adjusted = computed(() => {
    const structure = input.activeDraft.value?.structure;
    return Boolean(structure) &&
      (isEnlargedResumeLayout(structure!) || resumeLineSpacingPercent(structure!) !== 100);
  });
  let commitQueue = Promise.resolve();
  let activeArtifactId: string | undefined;

  watch(
    input.activeDraft,
    (draft) => {
      restorePersisted();
      if (draft?.artifactId !== activeArtifactId) {
        maximumPercent.value = RESUME_LINE_SPACING_MAX_PERCENT;
        textMaximumPercent.value = maximumResumeTextSizePercent(draft?.structure.layout_template_id);
        activeArtifactId = draft?.artifactId;
      }
    },
    { immediate: true },
  );

  function preview(value: number): void {
    percent.value = Math.min(
      maximumPercent.value,
      clampResumeLineSpacingPercent(value),
    );
  }

  function previewText(value: number): void {
    textPercent.value = Math.min(textMaximumPercent.value, clampText(value));
  }

  function updateMaximum(value: number): void {
    const measured = clampResumeLineSpacingPercent(value);
    const persisted = input.activeDraft.value
      ? resumeLineSpacingPercent(input.activeDraft.value.structure)
      : measured;
    maximumPercent.value = Math.max(measured, persisted);
    if (percent.value > maximumPercent.value) {
      percent.value = maximumPercent.value;
    }
  }

  function updateTextMaximum(value: number): void {
    const draft = input.activeDraft.value;
    const measured = clampText(value);
    textMaximumPercent.value = Math.max(measured, draft ? resumeTextSizePercent(draft.structure) : measured);
    if (textPercent.value > textMaximumPercent.value) textPercent.value = textMaximumPercent.value;
  }

  function commit(value: number): Promise<void> {
    const target = Math.min(
      maximumPercent.value,
      clampResumeLineSpacingPercent(value),
    );
    percent.value = target;
    return change((draft) => resumeLineSpacingPercent(draft.structure) === target ? undefined
      : desktopApi.resumeDrafts.setLineSpacing({
        artifactId: draft.artifactId,
        expectedRevision: draft.revision,
        scalePercent: target,
      }));
  }

  function commitText(value: number): Promise<void> {
    const target = Math.min(textMaximumPercent.value, clampText(value));
    textPercent.value = target;
    return change((draft) => resumeTextSizePercent(draft.structure) === target ? undefined
      : setBoth(draft, resumeLineSpacingPercent(draft.structure), target));
  }

  /** The largest layout that keeps one page; the host measures and chooses it. */
  function fit(): Promise<void> {
    return change((draft) => desktopApi.resumeDrafts.fitToPage({
      artifactId: draft.artifactId, expectedRevision: draft.revision,
    }));
  }

  function reset(): Promise<void> {
    return change((draft) => adjusted.value ? setBoth(draft, 100, 100) : undefined);
  }

  function setBoth(draft: ResumeDraftDetail, scalePercent: number, textSizePercent: number) {
    return desktopApi.resumeDrafts.setLineSpacing({
      artifactId: draft.artifactId, expectedRevision: draft.revision, scalePercent, textSizePercent,
    });
  }

  function change(
    save: (draft: ResumeDraftDetail) => Promise<ResumeDraftDetail> | undefined,
  ): Promise<void> {
    commitQueue = commitQueue.then(async () => {
      if (!await input.flushTextEdits()) {
        restorePersisted();
        return;
      }
      const draft = input.activeDraft.value;
      const saved = draft && save(draft);
      if (!saved) return;
      saving.value = true;
      input.localSaveState.value = "saving";
      input.error.value = undefined;
      try {
        if (!await input.showChanged(saved)) return;
        input.localSaveState.value = "saved";
        await input.reloadDrafts();
      } catch (cause: unknown) {
        restorePersisted();
        input.error.value = resumeErrorMessage(cause);
        input.localSaveState.value = "error";
      } finally {
        saving.value = false;
      }
    });
    return commitQueue;
  }

  async function flush(): Promise<void> {
    await commitQueue;
  }

  function clear(): void {
    percent.value = 100;
    maximumPercent.value = RESUME_LINE_SPACING_MAX_PERCENT;
    textPercent.value = 100;
    textMaximumPercent.value = maximumResumeTextSizePercent(undefined);
    activeArtifactId = undefined;
  }

  function clampText(value: number): number {
    return clampResumeTextSizePercent(value, input.activeDraft.value?.structure.layout_template_id);
  }

  function restorePersisted(): void {
    const draft = input.activeDraft.value;
    percent.value = draft ? resumeLineSpacingPercent(draft.structure) : 100;
    textPercent.value = draft ? resumeTextSizePercent(draft.structure) : 100;
  }

  return {
    percent, maximumPercent, textPercent, textMaximumPercent, textLimitPercent, saving, adjusted,
    preview, previewText, updateMaximum, updateTextMaximum, commit, commitText, fit, reset, flush, clear,
  };
}
