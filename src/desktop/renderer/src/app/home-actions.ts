import { ref, watch } from "vue";

import type { ApplicationReferenceOptions } from "@desktop/types";
import { publishComposerDraft } from "../chat/composer-draft-channel";
import { labelled } from "../chat/request-label";
import { translateSentences } from "../i18n/host-sentences";
import { translateFormat } from "../i18n/locale";
import { requestAddJob } from "../job-assets/add-job-request";
import { desktopApi } from "../lib/desktop-api";
import { connectModel } from "../settings/open-settings";
import type { HomeAction } from "./empty-state-suggestions";
import { dropKind } from "./first-resume";
import { ipcErrorText } from "./ipc-error-text";
import type { AppShell } from "./use-app-shell";

const IMPORT_REQUEST = "请把这份材料尽可能完整地沉淀到我的经历，保留全部数字、关键产出和逻辑链。";

type Shell = Pick<AppShell, "conversationAttachment" | "current" | "openApply" | "showFindJobs" | "showTracker"
  | "send" | "startJdAction" | "toggleBrowser">;

/** What the cards of the empty chat do. Each one ends where the next step of an application is. */
export function useHomeActions(shell: Shell, home: { nextJob(): ApplicationReferenceOptions["jds"][number] | undefined; refresh(): Promise<void> }) {
  /** What just happened, or why it did not, above the cards. */
  const notice = ref<{ text: string; failed: boolean }>();
  watch(() => shell.current.value?.id, () => { notice.value = undefined; });

  /** The chat that was last asked to organise a resume, and whether that answer is still being written. */
  let asked: { chat: string; running: boolean } | undefined;

  /** Until its card is answered there is still no experience, and a second file would look like the first. */
  async function organising(chat: string): Promise<boolean> {
    // After a restart only the open chat is known; a card may wait in it.
    const where = asked?.chat ?? (shell.current.value?.messages?.length ? chat : undefined);
    if (!where) return false;
    return Boolean(asked?.running) || (await desktopApi.agent.pendingApprovals(where).catch(() => [])).length > 0;
  }

  /** Choosing the file was the decision: it is sent with the one request a resume is for. */
  async function organise(picture: boolean): Promise<void> {
    const request = translateSentences(IMPORT_REQUEST);
    // Text read from a picture is checked by the user first.
    const file = picture ? undefined : shell.conversationAttachment.attachment.value?.filename;
    if (!picture) await keepFirstResume();
    labelled(request, { line: file ? "整理这份简历：{what}" : "整理这份简历", doing: "整理简历", what: file });
    if (picture) return publishComposerDraft(request);
    const mine = { chat: shell.current.value?.id ?? "", running: true as boolean };
    asked = mine;
    try {
      await shell.send(request);
    } finally {
      mine.running = false;
    }
  }

  /**
   * The first resume is kept as a file to send before anything else: the card that organises it waits in
   * memory only, and a restart would leave nothing. The card does not store the same file twice.
   */
  async function keepFirstResume(): Promise<void> {
    const chat = shell.current.value?.id;
    const attached = shell.conversationAttachment.attachment.value;
    if (!chat || !attached) return;
    try {
      const file = { conversationId: chat, fileId: attached.id };
      if (!await dropKind(desktopApi, file) || (await desktopApi.deliveryResumeFiles.list()).length) return;
      await desktopApi.attachments.keepOriginal(file);
      await home.refresh();
    } catch { /* Organising goes on, and its card keeps the file too. */ }
  }

  /** A resume handed over before there is any: there is nothing else it can be for. */
  async function takeDropped(alone = () => true): Promise<void> {
    notice.value = undefined;
    try {
      const chat = shell.current.value?.id;
      const attached = shell.conversationAttachment.attachment.value;
      // A second file waits beside the message box like any attachment.
      if (!chat || !attached || await organising(chat)) return;
      const next = await dropKind(desktopApi, { conversationId: chat, fileId: attached.id });
      // The user moved on while it was being read.
      if (!next || !alone() || shell.current.value?.id !== chat || shell.conversationAttachment.attachment.value?.id !== attached.id) return;
      if (next === "organise") return await organise(false);
      const kept = await desktopApi.attachments.keepOriginal({ conversationId: chat, fileId: attached.id });
      await shell.conversationAttachment.takeOff(chat, attached.id);
      await home.refresh();
      notice.value = { text: translateFormat("已保存《{file}》，投递时可以直接用它。", { file: kept.title }), failed: false };
    } catch (cause: unknown) {
      notice.value = { text: ipcErrorText(cause), failed: true };
    }
  }

  const actions: Record<HomeAction, () => void | Promise<void>> = {
    connectModel: () => connectModel(),
    addJob() {
      requestAddJob();
      shell.showFindJobs("mine");
    },
    applyJob() {
      const job = home.nextJob();
      if (job) shell.openApply(job.id);
      else shell.showFindJobs("mine");
    },
    async writeResume() {
      const job = home.nextJob();
      if (job) await shell.startJdAction("generate", job.id, job.title, job.company);
    },
    recordApplication() {
      shell.showTracker({ create: {} });
    },
    /** The file is kept as it is; the page moves on to choosing a job. */
    async saveDeliveryResume() {
      const file = await desktopApi.deliveryResumeFiles.importFile();
      if (!file) return;
      await home.refresh();
      notice.value = { text: translateFormat("已保存《{file}》，投递时可以直接用它。", { file: file.title }), failed: false };
    },
    async importExperience() {
      const chosen = await shell.conversationAttachment.select();
      if (chosen) await organise(chosen === "picture");
    },
    openLibrary: () => shell.showFindJobs("mine"),
    openTracker: () => shell.showTracker({}),
    openBrowser: () => shell.toggleBrowser(),
  };

  async function run(action: HomeAction): Promise<void> {
    notice.value = undefined;
    try {
      await actions[action]();
    } catch (cause: unknown) {
      notice.value = { text: ipcErrorText(cause), failed: true };
    }
  }

  return { notice, run, takeDropped };
}
