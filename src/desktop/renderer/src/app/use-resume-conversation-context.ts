import { ref, watch, type Ref } from "vue";

import type {
  ConversationDetail,
  ConversationSummary,
  ConversationsDesktopApi,
  ResumeDraftDetail,
  ResumeChatReference,
} from "../../../shared/types.js";
import { desktopErrorMessage } from "../chat/desktop-error-message.js";
import { latestLinkedConversation } from
  "../chat/resume-conversation-navigation.js";
import type { AppView } from "./use-pages.js";

interface SessionPort {
  workspaceReady: Ref<boolean>;
  conversations: Ref<ConversationSummary[]>;
  current: Ref<ConversationDetail | undefined>;
  running: Ref<boolean>;
  runError: Ref<string | undefined>;
  createConversation(): Promise<void>;
  selectConversation(id: string): Promise<void>;
  reloadConversation(id: string): Promise<void>;
}

interface WorkspacePort {
  activeDraft: Ref<ResumeDraftDetail | undefined>;
  openDraft(id: string): Promise<ResumeDraftDetail | undefined>;
  refreshActive(): Promise<void>;
}

interface PreviewPort {
  resumeOperationContext: Ref<ResumeChatReference | undefined>;
  activateLocalResumeContext(draft: ResumeDraftDetail): void;
  clearResumeOperationContext(): void;
  resetResumePreview(): void;
}

interface Options {
  session: SessionPort;
  workspace: WorkspacePort;
  preview: PreviewPort;
  activeView: Ref<AppView>;
  activeArtifactType: Ref<"resume" | "jd" | "match">;
  artifactOpen: Ref<boolean>;
  closeNarrowSidebar(): void;
  /** The window is too narrow for both: only a click on the resume opens it. */
  previewReplacesChat?(): boolean;
  /** False while an answer is being written: no other chat opens, and the user is told so. */
  chatFree(): boolean;
  /** Puts the cursor into the message field. */
  focusComposer(): Promise<void>;
  conversationsApi: ConversationsDesktopApi;
}

export function useResumeConversationContext(options: Options) {
  const resetConfirmation = ref(false);
  const resettingContext = ref(false);

  watch(options.session.workspaceReady, (ready) => {
    if (ready) void restoreCurrentResumeContext();
  });

  async function openResumeDraft(
    artifactId: string,
    resetPreview = true,
  ): Promise<void> {
    const beside = options.session.running.value && ofOpenChat(artifactId);
    if (!beside && !options.chatFree()) return;
    if (resetPreview) options.preview.resetResumePreview();
    prepareResumeView(true);
    const initial = await options.workspace.openDraft(artifactId);
    if (initial && beside) options.preview.activateLocalResumeContext(initial);
    if (beside) return;
    if (!initial) return;
    const linked = latestLinkedConversation(
      initial,
      options.session.conversations.value,
    );
    await linkAndSelect(artifactId, linked?.id);
    const current = await options.workspace.openDraft(artifactId) ?? initial;
    options.preview.activateLocalResumeContext(current);
  }

  function ofOpenChat(artifactId: string): boolean {
    const chat = options.session.current.value;
    return chat?.activeResumeArtifactId === artifactId ||
      Boolean(chat?.resumeArtifacts.some((artifact) => artifact.artifactId === artifactId));
  }

  async function restoreCurrentResumeContext(): Promise<boolean> {
    const artifactId = options.session.current.value?.activeResumeArtifactId;
    if (!artifactId) return false;
    const draft = await options.workspace.openDraft(artifactId);
    if (!draft) return false;
    prepareResumeView();
    options.preview.activateLocalResumeContext(draft);
    return true;
  }

  function openChatPage(): void {
    options.closeNarrowSidebar();
    options.activeView.value = "chat";
  }

  /** Back to the open chat, with the resume it is about: leaving the chat has put that away. */
  async function showChat(): Promise<void> {
    const open = options.session.current.value;
    if (open) await selectChat(open.id);
    else openChatPage();
  }

  async function selectChat(conversationId: string): Promise<boolean> {
    if (options.session.running.value && options.session.current.value?.id === conversationId) {
      openChatPage();
      return true;
    }
    if (!options.chatFree()) return false;
    options.preview.resetResumePreview();
    options.activeView.value = "chat";
    options.artifactOpen.value = false;
    options.closeNarrowSidebar();
    await options.session.selectConversation(conversationId);
    await restoreCurrentResumeContext();
    return true;
  }

  async function createChat(): Promise<boolean> {
    if (!options.chatFree()) return false;
    options.preview.resetResumePreview();
    options.activeView.value = "chat";
    options.artifactOpen.value = false;
    options.closeNarrowSidebar();
    await options.session.createConversation();
    await options.focusComposer();
    return true;
  }

  function requestContextReset(): void {
    if (!localReference() || options.session.running.value) return;
    resetConfirmation.value = true;
  }

  async function confirmContextReset(): Promise<void> {
    const reference = localReference();
    if (!reference || resettingContext.value) return;
    resettingContext.value = true;
    try {
      const created = await options.conversationsApi.createForResume(
        reference.artifactId,
      );
      await options.session.reloadConversation(created.id);
      await options.workspace.refreshActive();
      const draft = options.workspace.activeDraft.value;
      if (draft) options.preview.activateLocalResumeContext(draft);
      resetConfirmation.value = false;
      prepareResumeView();
    } catch (error: unknown) {
      options.session.runError.value = desktopErrorMessage(error);
    } finally {
      resettingContext.value = false;
    }
  }

  async function clearResumeOperationContext(): Promise<void> {
    const conversationId = options.session.current.value?.id;
    try {
      if (conversationId) {
        await options.conversationsApi.clearResumeContext(conversationId);
        await options.session.reloadConversation(conversationId);
      }
      options.preview.clearResumeOperationContext();
    } catch (error: unknown) {
      options.session.runError.value = desktopErrorMessage(error);
    }
  }

  async function linkAndSelect(
    artifactId: string,
    conversationId?: string,
  ): Promise<void> {
    const detail = conversationId
      ? await options.conversationsApi.bindResume({ conversationId, artifactId })
      : await options.conversationsApi.createForResume(artifactId);
    await options.session.reloadConversation(detail.id);
  }

  function localReference(): ResumeChatReference | undefined {
    const reference = options.preview.resumeOperationContext.value;
    return reference?.source === "local" ? reference : undefined;
  }

  function prepareResumeView(asked = false): void {
    // The end of an answer opens the resume beside the chat, and leaves another page alone.
    if (asked) openChatPage();
    else if (options.activeView.value === "chat") options.closeNarrowSidebar();
    options.activeArtifactType.value = "resume";
    if (asked || !options.previewReplacesChat?.()) options.artifactOpen.value = true;
  }

  return {
    clearResumeOperationContext,
    confirmContextReset,
    createChat,
    openResumeDraft,
    requestContextReset,
    resetConfirmation,
    resettingContext,
    restoreCurrentResumeContext,
    selectChat,
    showChat,
  };
}
