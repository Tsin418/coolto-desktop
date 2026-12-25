import type { Ref } from "vue";
import type { JdChatReference, ResumeChatReference } from "@desktop/types";

import { publishComposerDraft } from "../chat/composer-draft-channel";
import { translate } from "../i18n/locale";
import { desktopApi } from "../lib/desktop-api";
import { aiReady } from "../settings/ai-ready";
import { tabToPickAJob } from "./empty-state-stage";
import type { Pages } from "./use-pages";
import { useApplyPanel } from "./use-apply-panel";
import { useApplyQueue } from "./use-apply-queue";
import { useChatRequests } from "./use-chat-requests";
import { useDeliveryResumeActions } from "./use-delivery-resume-actions";
import { useExperienceImportNavigation } from "./use-experience-import-navigation";
import { useJobFlowNavigation } from "./use-job-flow-navigation";

export function useWorkspaceFlows(input: {
  pages: Pages;
  /** Both answer false while an answer is being written; the user was told so. */
  createChat(): Promise<boolean>;
  selectConversation(conversationId: string): Promise<boolean>;
  send(text: string, reference?: JdChatReference, resume?: ResumeChatReference): Promise<unknown>;
  attachment: { attachment: Ref<unknown>; select(): Promise<unknown> };
  setError(message: string): void;
  workspaceReady: Ref<boolean>;
}) {
  const jobFlow = useJobFlowNavigation(input.pages);
  const requests = useChatRequests(input);
  const deliveryResume = useDeliveryResumeActions({
    openFile: jobFlow.openDeliveryResumeFile,
    // With nothing saved yet the own list is empty: go where jobs come from.
    openJobs: async () => input.pages.showFindJobs(tabToPickAJob((await desktopApi.applications.references()).jds)),
    createChat: input.createChat,
    send: (text) => input.send(text),
    setError: input.setError,
  });
  const experienceImport = useExperienceImportNavigation({
    pages: input.pages,
    selectConversation: input.selectConversation,
  });
  const apply = useApplyPanel({
    showTracker: jobFlow.showTracker,
    startJdAction: requests.startJdAction,
    queue: useApplyQueue(input.setError, input.workspaceReady),
  });

  /** An old resume: the assistant reads it in a chat. Without one the file itself is kept to send. */
  async function importResume(): Promise<void> {
    if (!await aiReady(desktopApi)) return deliveryResume.importDeliveryResumeFile();
    if (!await input.createChat()) return;
    // A file and a picture both count; a cancelled choice leaves the box empty.
    if (await input.attachment.select()) {
      publishComposerDraft(translate("请从这份简历里整理我的个人信息和全部经历。"));
    }
  }

  return { apply, deliveryResume, experienceImport, importResume, jobFlow, requests };
}
