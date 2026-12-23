import { ref } from "vue";

import type {
  ExperienceDetail,
  ExperienceExecutionResult,
  ExperienceRevision,
  ExperienceSyncIssueView,
  ExperienceWriteProposal,
} from "@desktop/types";
import type { ExperienceProposalKind } from "../../../../experience/maintenance-types.js";
import { ipcErrorText } from "../app/ipc-error-text";
import { desktopApi } from "../lib/desktop-api";
import { translate } from "../i18n/locale";
import { announceSaved } from "../lib/announce-saved";
import {
  draftFromExperience,
  emptyExperienceDraft,
  toExperienceCreateInput,
  toExperienceEditChanges,
  type ExperienceFormDraft,
} from "./experience-form";
import { useUnsavedExperience } from "./use-unsaved-experience";

type EditorMode = "create" | "edit";
type DetailAction = "archive" | "restore" | "delete";
type SyncAction = "accept_server" | "reapply" | "save_as_new";

export function useExperienceMaintenance(
  onApplied: (
    result: ExperienceExecutionResult,
    kind: ExperienceProposalKind,
  ) => Promise<void>,
) {
  const editorMode = ref<EditorMode>();
  const editorExperienceId = ref<string>();
  // The Experience as the editor loaded it: the base its save is checked against.
  let editorSource: ExperienceDetail | undefined;
  const initialDraft = ref<ExperienceFormDraft>();
  const dirty = ref(false);
  const proposal = ref<ExperienceWriteProposal>();
  const syncIssue = ref<ExperienceSyncIssueView>();
  const busy = ref(false);
  const error = ref<string>();
  const unsaved = useUnsavedExperience({
    dirty: () => Boolean(editorMode.value) && dirty.value,
    discard: discardEditor,
  });

  function startCreate(): void {
    editorMode.value = "create";
    editorExperienceId.value = undefined;
    editorSource = undefined;
    initialDraft.value = emptyExperienceDraft();
    dirty.value = false;
    error.value = undefined;
  }

  function startEdit(experience: ExperienceDetail): void {
    editorMode.value = "edit";
    editorExperienceId.value = experience.id;
    editorSource = experience;
    initialDraft.value = draftFromExperience(experience);
    dirty.value = false;
    error.value = undefined;
  }

  function requiredEditorSource(): ExperienceDetail {
    if (!editorExperienceId.value || editorSource?.id !== editorExperienceId.value) {
      throw new Error(translate("当前编辑经历不存在"));
    }
    return editorSource;
  }

  async function review(draft: ExperienceFormDraft): Promise<void> {
    if (!editorMode.value) return;
    await run(async () => {
      const source = editorMode.value === "edit" ? requiredEditorSource() : undefined;
      proposal.value = !source
        ? await desktopApi.experiences.prepareCreate(toExperienceCreateInput(draft))
        : await desktopApi.experiences.prepareUpdate({
            experienceId: source.id,
            changes: toExperienceEditChanges(source, draft),
          });
    });
    // Saving before leaving ends here when there is nothing to confirm.
    if (!proposal.value) unsaved.settle(false);
  }

  async function prepareAction(
    experienceId: string,
    action: DetailAction,
  ): Promise<void> {
    await run(async () => {
      proposal.value = action === "archive"
        ? await desktopApi.experiences.prepareArchive(experienceId)
        : action === "restore"
          ? await desktopApi.experiences.prepareRestore(experienceId)
          : await desktopApi.experiences.prepareDelete(experienceId);
    });
  }

  async function prepareRestoreRevision(
    experienceId: string,
    revision: ExperienceRevision,
  ): Promise<void> {
    await run(async () => {
      proposal.value = await desktopApi.experiences.prepareRestoreRevision({
        experienceId,
        revisionId: revision.id,
      });
    });
  }

  async function openSyncIssue(experienceId: string): Promise<void> {
    await run(async () => {
      syncIssue.value = await desktopApi.experiences.syncIssue(experienceId);
    });
  }

  async function prepareSyncAction(action: SyncAction): Promise<void> {
    const experienceId = syncIssue.value?.experienceId;
    if (!experienceId) return;
    await run(async () => {
      proposal.value = action === "accept_server"
        ? await desktopApi.experiences.prepareAcceptServer(experienceId)
        : action === "reapply"
          ? await desktopApi.experiences.prepareReapply(experienceId)
          : await desktopApi.experiences.prepareSaveAsNew(experienceId);
      syncIssue.value = undefined;
    });
  }

  async function executeProposal(): Promise<void> {
    const current = proposal.value;
    if (!current) return;
    await run(async () => {
      const result = await desktopApi.experiences.executeProposal(current.id);
      proposal.value = undefined;
      syncIssue.value = undefined;
      discardEditor();
      await onApplied(result, current.kind);
      announceSaved(current.kind);
      unsaved.settle(true);
    });
  }

  async function requestCancelEditor(): Promise<void> {
    if (await unsaved.confirmLeave()) discardEditor();
  }

  function discardEditor(): void {
    editorMode.value = undefined;
    editorExperienceId.value = undefined;
    editorSource = undefined;
    initialDraft.value = undefined;
    dirty.value = false;
    error.value = undefined;
  }

  function closeProposal(): void {
    proposal.value = undefined;
    error.value = undefined;
    unsaved.settle(false);
  }

  async function run(task: () => Promise<void>): Promise<void> {
    busy.value = true;
    error.value = undefined;
    try {
      await task();
    } catch (cause) {
      error.value = messageOf(cause);
    } finally {
      busy.value = false;
    }
  }

  return {
    busy, closeProposal, confirmLeave: unsaved.confirmLeave, dirty, discardEditor,
    editorExperienceId, editorMode, error, executeProposal, initialDraft, openSyncIssue, prepareAction,
    prepareRestoreRevision, prepareSyncAction, proposal, requestCancelEditor, review, startCreate,
    startEdit, syncIssue, unsaved,
  };
}

function messageOf(cause: unknown): string {
  return ipcErrorText(cause, "经历操作失败，请重试");
}
