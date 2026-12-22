import { ref } from "vue";

import type { JobRepositoryResume, ResumeTarget } from "@desktop/types";
import type { ResumeDraftSummary } from "../../../../resume/draft/types.js";
import { ipcErrorText } from "../app/ipc-error-text";
import { translateFormat } from "../i18n/locale";
import { desktopApi } from "../lib/desktop-api";
import type { useResumeWorkspace } from "../resume-workspace/use-resume-workspace";

/** One resume for the person using it: the saved one, its local draft, or both. */
export interface ResumeSubject extends ResumeTarget { title: string; archived: boolean }

export interface ResumeChange {
  kind: "renamed" | "copied" | "deleted" | "archived";
  artifactId: string | null;
  /** Library entry to show next; none after a deletion. */
  entryId: string | null;
  /** The new name after a rename. */
  title?: string;
}

export function resumeSubject(resume: JobRepositoryResume): ResumeSubject {
  const { cloud, local, displayTitle } = resume.entry;
  return {
    title: displayTitle, archived: cloud?.status === "archived",
    resumeId: cloud?.resumeId ?? null, artifactId: local?.artifactId ?? null,
  };
}

export function draftSubject(draft: ResumeDraftSummary): ResumeSubject {
  return {
    title: draft.title, archived: false,
    resumeId: draft.cloudResumeId ?? null, artifactId: draft.artifactId,
  };
}

/** Renaming, copying, archiving and deleting a resume, from the library and from the sidebar. */
export function useResumeMaintenance(changed: (change: ResumeChange) => Promise<void> | void) {
  const dialog = ref<{ mode: "rename" | "delete"; subject: ResumeSubject; applications: number; proposalId?: string }>();
  const busy = ref(false);
  const error = ref<string>();
  const api = desktopApi.jobAssets;

  function openRename(subject: ResumeSubject): void {
    error.value = undefined;
    dialog.value = { mode: "rename", subject, applications: 0 };
  }

  async function openDelete(subject: ResumeSubject): Promise<void> {
    let prepared: { id: string; applications: number } | undefined;
    await run(async () => { prepared = await api.prepareResumeDelete(targetOf(subject)); });
    // Shown when nothing is running any more: a disabled button cannot take the focus.
    if (prepared) dialog.value = { mode: "delete", subject, applications: prepared.applications, proposalId: prepared.id };
  }

  function copy(subject: ResumeSubject): Promise<void> {
    return run(async () => {
      const title = translateFormat("{title}（副本）", { title: subject.title.slice(0, 100) });
      const { resumeId, artifactId } = await api.copyResume({ ...targetOf(subject), title });
      await changed({ kind: "copied", artifactId, entryId: resumeId ? `cloud:${resumeId}` : `local:${artifactId}` });
    });
  }

  function rename(title: string): Promise<void> {
    return run(async () => {
      const subject = dialog.value!.subject;
      if (title.trim() !== subject.title) await api.renameResume({ ...targetOf(subject), title });
      dialog.value = undefined;
      await changed({ ...changeOf("renamed", subject), title: title.trim() });
    });
  }

  function remove(): Promise<void> {
    return run(async () => {
      const { subject, proposalId } = dialog.value!;
      await api.executeResumeDelete(proposalId!);
      dialog.value = undefined;
      await changed({ ...changeOf("deleted", subject), entryId: null });
    });
  }

  function setArchived(subject: ResumeSubject, archive: boolean): Promise<void> {
    return run(async () => {
      await desktopApi.library.archive({ resumeId: subject.resumeId!, archive });
      dialog.value = undefined;
      await changed(changeOf("archived", subject));
    });
  }

  function close(): void { dialog.value = undefined; error.value = undefined; }

  async function run(action: () => Promise<void>): Promise<void> {
    if (busy.value) return;
    busy.value = true;
    error.value = undefined;
    try {
      await action();
    } catch (cause) {
      error.value = ipcErrorText(cause, "简历操作失败");
    } finally {
      busy.value = false;
    }
  }

  return { dialog, busy, error, openRename, openDelete, copy, rename, remove, setArchived, close };
}

function targetOf({ resumeId, artifactId }: ResumeSubject): ResumeTarget {
  return { resumeId: resumeId ?? null, artifactId: artifactId ?? null };
}

function changeOf(kind: ResumeChange["kind"], { resumeId, artifactId }: ResumeSubject): ResumeChange {
  return { kind, artifactId: artifactId ?? null, entryId: resumeId ? `cloud:${resumeId}` : `local:${artifactId}` };
}

/** Brings the open resume and the sidebar list in line with a change made elsewhere. */
export async function applyResumeChange(
  workspace: Pick<ReturnType<typeof useResumeWorkspace>, "activeDraft" | "clear" | "loadDrafts">,
  change: ResumeChange,
): Promise<void> {
  const open = Boolean(change.artifactId) && workspace.activeDraft.value?.artifactId === change.artifactId;
  // In place: another draft object would open the chat, wherever the user is.
  if (open && change.kind === "renamed") Object.assign(workspace.activeDraft.value!, { title: change.title, titleEdited: true });
  if (open && change.kind === "deleted") workspace.clear();
  await workspace.loadDrafts();
}
