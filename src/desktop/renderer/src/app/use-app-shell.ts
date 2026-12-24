import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import type { JdChatReference, ResumeChatReference } from "@desktop/types";
import { toMessageAttachment } from "../attachments/attachment-formatters";
import { useConversationAttachment } from "../attachments/use-conversation-attachment";
import { useBrowserState } from "../browser/use-browser-state";
import { useFillProgress } from "../browser/use-fill-progress";
import { useChatScroll } from "../chat/use-chat-scroll";
import { useChatSession } from "../chat/use-chat-session";
import { useStreamingElapsed } from "../chat/use-streaming-elapsed";
import { desktopApi, getBaseDesktopApi } from "../lib/desktop-api";
import { useResumeWorkspace } from "../resume-workspace/use-resume-workspace";
import { useAppUpdates } from "../updates/use-app-updates";
import { useBrowserAgentTaskNavigation } from "./use-browser-agent-task-navigation";
import { useChatGate } from "./use-chat-gate";
import { usePages } from "./use-pages";
import { useResumeLibraryPreview } from "./use-resume-library-preview";
import { focusComposer } from "./focus-composer";
import { useResumeConversationContext } from
  "./use-resume-conversation-context";
import { useResumeInstructionActions } from "./use-resume-instruction-actions";
import { useSidePanelFocus } from "./use-side-panel-focus";
import { useSidebar } from "./use-sidebar";
import { useStartPage } from "./use-start-page";
import { useTheme } from "./use-theme";
import { useWindowCloseSave } from "./use-window-close-save";
import { useWorkspaceFlows } from "./use-workspace-flows";

export function useAppShell() {
  const { closeNarrowSidebar, narrowScreen, showSidebar, sidebarOpen } = useSidebar();
  const artifactOpen = ref(false);
  const activeArtifactType = ref<"resume" | "jd" | "match">("resume");
  const pages = usePages(leaveChat);
  const { activeView } = pages;
  const resumeWorkspace = useResumeWorkspace();
  const session = useChatSession(resumeWorkspace, (message) => gate.reportError(message));
  // Here and not on the chat page, which is gone while another page is open.
  const { elapsed: streamingElapsed } = useStreamingElapsed(session.running);
  const gate = useChatGate(session.running, session.runError, activeView);
  const choosingStartPage = useStartPage(session.workspaceReady, activeView, getBaseDesktopApi(),
    () => Boolean(session.pendingApproval.value));
  const updates = useAppUpdates();
  const conversationAttachment = useConversationAttachment(
    () => session.current.value?.id,
  );
  const browser = useBrowserState();
  const fillProgress = useFillProgress(() => session.current.value?.id);
  const { page: browserPageHandoff, task: agentTaskFocusRequest, focusTask } =
    useBrowserAgentTaskNavigation();
  const { dark, toggleTheme } = useTheme();
  useWindowCloseSave(resumeWorkspace);
  useSidePanelFocus(artifactOpen, () => narrowScreen.matches);
  onMounted(fillProgress.mount);
  onBeforeUnmount(fillProgress.unmount);
  const scroller = useChatScroll(() => session.current.value, [
    session.streamingText, session.toolRuns, session.jdArtifacts, session.matchReports, fillProgress.records,
    session.running, () => session.current.value?.lastRun?.updatedAt,
  ], [session.runError, session.pendingApproval, fillProgress.lastOutcome, fillProgress.captcha]);
  const resumePreview = useResumeLibraryPreview({
    activeView,
    activeArtifactType, artifactOpen,
    clearLocalError: () => { resumeWorkspace.error.value = undefined; },
    closeNarrowSidebar,
    draftIds: () => resumeWorkspace.drafts.value.map((draft) => draft.artifactId),
    openLocalDraft: (artifactId) =>
      resumeConversations.openResumeDraft(artifactId, false),
    sendInstruction: (text, reference) => send(text, reference),
    running: session.running,
    chatFree: gate.chatFree,
    showResumes: () => pages.showMaterials("resumes"),
  });
  const resumeConversations = useResumeConversationContext({
    session,
    workspace: resumeWorkspace,
    preview: resumePreview,
    focusComposer,
    activeView,
    activeArtifactType,
    artifactOpen,
    closeNarrowSidebar,
    chatFree: gate.chatFree,
    previewReplacesChat: () => narrowScreen.matches,
    conversationsApi: desktopApi.conversations,
  });
  watch(
    () => resumeWorkspace.activeDraft.value,
    (draft) => {
      if (!draft) return;
      resumePreview.adoptCreatedLocalDraft(draft);
      activeArtifactType.value = "resume";
      if (!narrowScreen.matches) artifactOpen.value = true;
      // A draft written while the user is on another page waits beside the chat.
      if (activeView.value === "chat") closeNarrowSidebar();
    },
  );
  async function send(
    text: string,
    resumeReference?: ResumeChatReference,
    jdReference?: JdChatReference,
    fromBrowser = false,
  ): Promise<void> {
    // A request from a panel is answered in the chat, which the panel covers there.
    if (narrowScreen.matches) artifactOpen.value = false;
    // A file the user has just added is for their own next message.
    const attachment = fromBrowser ? undefined : conversationAttachment.attachment.value;
    await session.send(
      text, resumeReference, jdReference,
      attachment ? [toMessageAttachment(attachment)] : undefined,
    );
    await afterRun(fromBrowser);
  }
  async function retry(): Promise<void> {
    await session.retry();
    await afterRun();
  }
  async function afterRun(keepFile = false): Promise<void> {
    await resumeConversations.restoreCurrentResumeContext();
    // A message that failed can be sent again, and needs its file for that.
    if (!keepFile && !session.runError.value) await conversationAttachment.remove().catch(() => undefined);
  }
  /** An answer being written goes on behind the other page, with the resume it is about. */
  function leaveChat(): void {
    if (!session.running.value) resumePreview.resetResumePreview();
    closeNarrowSidebar();
  }
  function openAgentTask(taskId: string): void {
    focusTask(taskId);
    // A task that just started gave its chat a name.
    void session.refreshConversationList().catch(() => undefined);
    pages.showPage("agent_tasks");
  }
  function openJdPanel(proposalId: string): void {
    resumePreview.resetResumePreview();
    session.openJdDetail(proposalId);
    activeArtifactType.value = "jd";
    artifactOpen.value = true;
  }
  function openMatchPanel(reportId: string): void {
    resumePreview.resetResumePreview();
    session.openMatchDetail(reportId);
    activeArtifactType.value = "match";
    artifactOpen.value = true;
  }
  async function toggleArtifact(): Promise<void> {
    artifactOpen.value = !artifactOpen.value;
    if (!artifactOpen.value) {
      resumePreview.resetResumePreview();
      return;
    }
    if (activeArtifactType.value === "jd" && session.activeJd.value) return;
    if (activeArtifactType.value === "match" && session.activeMatchReport.value) return;
    activeArtifactType.value = "resume";
    if (await resumeConversations.restoreCurrentResumeContext()) return;
    const first = resumeWorkspace.drafts.value[0];
    if (!resumeWorkspace.activeDraft.value && first && !session.running.value) {
      await resumeConversations.openResumeDraft(first.artifactId);
    }
  }
  async function toggleBrowser(): Promise<void> {
    if (browser.state.isOpen) await browser.close();
    else await browser.open({ theme: dark.value ? "dark" : "light" });
  }
  function draftCloudState(artifactId: string) {
    return resumeWorkspace.drafts.value.find(
      (draft) => draft.artifactId === artifactId,
    )?.cloudState;
  }

  const flows = useWorkspaceFlows({
    pages,
    createChat: resumeConversations.createChat,
    selectConversation: resumeConversations.selectChat,
    send: (text, reference, resume) => send(text, resume, reference),
    attachment: conversationAttachment,
    setError: gate.reportError,
  });
  const resumeInstructions = useResumeInstructionActions({
    workspace: resumeWorkspace,
  });

  return {
    ...session,
    activeArtifactType,
    agentTaskFocusRequest,
    ...pages,
    ...gate,
    artifactOpen,
    browser,
    browserPageHandoff,
    choosingStartPage,
    conversationAttachment,
    dark,
    desktopApi,
    draftCloudState,
    exportResume: resumeInstructions.exportPdf,
    fillProgress,
    ...resumePreview,
    ...resumeConversations,
    openJdPanel,
    openAgentTask,
    openMatchPanel,
    ...flows.jobFlow,
    ...flows.requests,
    ...flows.deliveryResume,
    ...flows.apply,
    importResume: flows.importResume,
    clearExperienceImportFocus: flows.experienceImport.clear,
    experienceImportFocus: flows.experienceImport.focus,
    openExperienceImportResult: flows.experienceImport.open,
    returnToImportConversation: flows.experienceImport.returnToConversation,
    resumeWorkspace,
    retry,
    saveResumeToCloud: resumeInstructions.saveToCloud,
    scroller,
    send,
    showSidebar,
    sidebarOpen,
    streamingElapsed,
    toggleArtifact,
    toggleBrowser,
    toggleTheme,
    ...updates,
  };
  }
export type AppShell = ReturnType<typeof useAppShell>;
