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
      const request = translateSentences(IMPORT_REQUEST);
      const chosen = await shell.conversationAttachment.select();
      // Choosing the file was the decision. Text read from a picture is checked by the user first.
      const file = shell.conversationAttachment.attachment.value?.filename;
      if (chosen) labelled(request, { line: file ? "整理这份简历：{what}" : "整理这份简历", doing: "整理简历", what: file });
      if (chosen === "file") await shell.send(request);
      else if (chosen === "picture") publishComposerDraft(request);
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

  return { notice, run };
}
