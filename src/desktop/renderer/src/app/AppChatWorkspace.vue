<script setup lang="ts">
import { computed, nextTick } from "vue";
import type { ChatMessage } from "@desktop/types";
import {
  ChatRunError,
  ChatRunTerminal,
  ChatMessageView,
  EmptyState,
  FillProgressCard,
  JdDetailPanel,
  MarkdownContent,
  MatchReportPanel,
  TaskChatNote, ToolActivity,
} from "./app-components";
import type { AppShell } from "./use-app-shell";
import { useEmptyStateStages } from "./use-empty-state-stages";
import { useHomeActions } from "./home-actions";
import ResumePreviewOutlet from "./ResumePreviewOutlet.vue";
import ChatPendingAction from "./ChatPendingAction.vue";
import ChatComposerHost from "./ChatComposerHost.vue";
import ChatHeaderHost from "./ChatHeaderHost.vue";
import MessageCards from "./MessageCards.vue";
import { useChatJobs } from "./use-chat-jobs";
import { rematch } from "./rematch";
import { regenerateResume } from "./regenerate-resume";
import { translateSentences } from "../i18n/host-sentences";
import { publishComposerDraft } from "../chat/composer-draft-channel";
import { editSentMessage } from "../chat/edit-sent-message";
import { saidUsable, unansweredMessage } from "../chat/chat-session-helpers";
import { terminalActions } from "../chat/continue-request";
import { polishAgain, polishUnanswered } from "../resume-workspace/polish-resume";
import { reportResumeRequest } from "../chat/job-steps";
const props = defineProps<{
  shell: AppShell;
  composerDisabled?: boolean;
  composerGuided?: boolean;
  composerGuidedText?: string | undefined;
  composerGuidedHighlight?: boolean;
}>();
const emit = defineEmits<{
  composerFocus: [];
  composerSend: [text: string];
  /** Everything for one application in one place: the shell opens it. */
  apply: [jdId: string];
}>();
const emptyStages = useEmptyStateStages(() => props.shell.current.value?.messages.length === 0);
const home = useHomeActions(props.shell, { nextJob: () => emptyStages.nextJob.value, refresh: emptyStages.refresh });
const jobs = useChatJobs(props.shell, (jdId) => emit("apply", jdId));
/** The tour shows this page without letting anything start from it. */
const locked = computed(() => Boolean(props.composerDisabled || props.composerGuided));
const {
  activeArtifactType,
  activeJd,
  activeMatchReport,
  approvalBusy,
  artifactOpen,
  conversationAttachment,
  current,
  fillProgress,
  openResumeDraft,
  pendingApproval,
  resolveApproval,
  resumeWorkspace,
  retry,
  runError,
  running,
  scroller,
  send,
  streamingText,
  toolRuns,
} = props.shell;
/** 合并附件实时状态到消息卡片；liveVersion 保证事件到来时重渲染。 */
const messagesWithLiveStatus = computed<ChatMessage[]>(() => {
  void conversationAttachment.liveVersion.value;
  const detail = current.value;
  if (!detail) return [];
  return detail.messages.map((message) =>
    !message.attachments?.length ? message : {
      ...message,
      attachments: message.attachments.map((a) => ({ ...a, status: conversationAttachment.liveStatusFor(detail.id, a.fileId) ?? a.status })),
    },
  );
});
const showRunTerminal = computed(() => {
  const terminal = current.value?.lastRun;
  if (!terminal || terminal.status === "completed" || running.value || runError.value) return false;
  if (terminal.status === "ready_for_approval") return resumeWorkspace.activeDraft.value?.generationReady === true;
  if (terminal.status === "usable") {
    return Boolean(resumeWorkspace.activeDraft.value?.deliveryManifest) && !saidUsable(current.value!.messages);
  }
  // A card that waits now is newer than the end of the run before it.
  return !pendingApproval.value;
});
/** The last message got no answer: asking again sends that message, not another one. */
const unanswered = computed(() => unansweredMessage(current.value) !== undefined);
/** The last thing the user said, while the message box is theirs to use. */
const editableId = computed(() => running.value || props.composerDisabled || props.composerGuided
  ? undefined : current.value?.messages.filter((message) => message.role === "user").at(-1)?.id);
const editMessage = (message: ChatMessage) => editSentMessage(message, {
  restoreFile: conversationAttachment.restore, reference: props.shell.referenceOf(message) });
const { streamingElapsed } = props.shell;
/** The chat is too long for the model: the same words go into the box of an empty one, to be sent there. */
async function askInNewChat(): Promise<void> {
  const last = current.value?.messages.filter((message) => message.role === "user").at(-1)?.content;
  await props.shell.createConversation();
  await nextTick();
  if (last) publishComposerDraft(last);
}
function sendRequest(text: string): void { void send(translateSentences(text)); }
const { continueLastRun, restartLastRun } = terminalActions({ polishing: () => polishUnanswered(current.value, props.shell.referenceOf),
  lastRun: () => current.value?.lastRun, unanswered: () => unanswered.value, resumeTask: props.shell.resumeTask,
  retry: () => polishAgain({ shell: props.shell, conversation: current.value, referenceOf: props.shell.referenceOf, retry, openDraft: openResumeDraft }), sendRequest });
</script>
<template>
      <ChatHeaderHost :shell="shell" @apply="$emit('apply', $event)" />
      <div class="workspace-body">
        <section class="chat-pane">
          <div ref="scroller" class="message-scroller">
            <div v-if="current" class="message-stream">
              <TaskChatNote v-if="current.lastRun && current.messages.length === 0 && !running && !pendingApproval" :conversation-id="current.id" @open="shell.openAgentTask" />
              <EmptyState
                v-else-if="emptyStages.stage.value && current.messages.length === 0 && !running && !pendingApproval"
                :stage="emptyStages.stage.value"
                :job-title="emptyStages.nextJob.value?.title"
                :notice="home.notice.value"
                @draft-prompt="publishComposerDraft"
                @use-prompt="send"
                @action="home.run"
              />
              <template v-for="message in messagesWithLiveStatus" :key="message.id">
                <ChatMessageView :message="message" :editable="message.id === editableId" :can-continue="!running && !locked && message === current.messages.at(-1)" @edit="editMessage(message)" @more="sendRequest('接着上面没写完的地方继续写')" />
                <MessageCards :shell="shell" :jobs="jobs" :message-id="message.id" :locked="locked" />
              </template>
              <ChatRunTerminal v-if="showRunTerminal" :terminal="current.lastRun!" @continue="continueLastRun" @restart="restartLastRun" @regenerate="regenerateResume(shell, current.lastRun!)" @open-draft="openResumeDraft" @new-chat="askInNewChat" />
              <article
                v-if="toolRuns.length || streamingText || (running && !pendingApproval)"
                class="chat-message role-assistant live-response chrome-enter"
                data-testid="chat-live-response"
              >
                <ToolActivity :runs="toolRuns" />
                <MarkdownContent
                  v-if="streamingText"
                  :content="streamingText"
                />
                <span v-if="running" class="stream-status"><span class="stream-dot" aria-hidden="true" /><span v-if="!toolRuns.length && !streamingText" role="status">{{ $t('正在处理') }}</span><span class="stream-elapsed">{{ streamingElapsed }}</span></span>
              </article>
              <MessageCards :shell="shell" :jobs="jobs" :locked="locked" />
              <ChatRunError v-if="runError" :message="runError" :can-retry="unanswered && !running" @retry="retry" @new-chat="askInNewChat" />
              <ChatPendingAction
                v-if="pendingApproval" :key="current.id"
                :request="pendingApproval"
                :busy="approvalBusy"
                :running="running"
                @decide="resolveApproval"
              />
              <FillProgressCard
                :records="fillProgress.records.value"
                :reviewing="fillProgress.reviewing.value"
                :writing="running"
                :reviewed="fillProgress.reviewed.value"
                :left="fillProgress.left.value"
                :reveal="fillProgress.revealField"
                :pending-count="fillProgress.pendingCount.value"
                :accepted-count="fillProgress.acceptedCount.value"
                :rejected-count="fillProgress.rejectedCount.value"
                :last-outcome="fillProgress.lastOutcome.value"
                :captcha="fillProgress.captcha.value"
                @abort="fillProgress.abortFill"
                @dismiss-outcome="fillProgress.dismissOutcome"
                @dismiss-captcha="fillProgress.dismissCaptcha"
              />
            </div>
          </div>
          <ChatComposerHost
            :shell="shell"
            :jobs="jobs"
            :dropped-file="home.takeDropped"
            :model-missing="emptyStages.stage.value === 'ai_setup'"
            :disabled="composerDisabled || !current"
            :guided="composerGuided"
            :guided-text="composerGuidedText"
            :guided-highlight="composerGuidedHighlight"
            @guided-focus="$emit('composerFocus')"
            @guided-send="$emit('composerSend', $event)"
          />
        </section>
        <ResumePreviewOutlet
          v-if="artifactOpen && activeArtifactType === 'resume'"
          :shell="shell"
        />
        <JdDetailPanel
          v-else-if="artifactOpen && activeArtifactType === 'jd' && activeJd"
          :data="activeJd"
          :busy="running"
          :locked="locked"
          @step="jobs.step($event, { jdId: activeJd.jdId!, title: activeJd.title, company: activeJd.company })"
        />
        <MatchReportPanel
          v-else-if="artifactOpen && activeArtifactType === 'match' && activeMatchReport"
          :data="activeMatchReport"
          :busy="running"
          @rematch="rematch(shell, activeMatchReport)"
          @apply="$emit('apply', activeMatchReport.jdId)"
          @generate="send(
            reportResumeRequest(activeMatchReport.jdTitle, activeMatchReport.jdCompany),
            undefined,
            { action: 'generate', jdId: activeMatchReport.jdId, title: activeMatchReport.jdTitle },
          )"
        />
      </div>
</template>
