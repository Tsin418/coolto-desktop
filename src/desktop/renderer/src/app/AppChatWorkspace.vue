<script setup lang="ts">
import { computed } from "vue";
import type { ChatMessage } from "@desktop/types";
import {
  ApprovalResults,
  ChatRunError,
  ChatRunTerminal,
  ChatMessageView,
  EmptyState,
  ExperienceImportResultCard,
  FillProgressCard,
  JdArtifactCard,
  JdDetailPanel,
  MarkdownContent,
  MatchReportPanel,
  ResumeArtifactCard,
  ToolActivity,
} from "./app-components";
import type { AppShell } from "./use-app-shell";
import { useStreamingElapsed } from "../chat/use-streaming-elapsed";
import { useEmptyStateStages } from "./use-empty-state-stages";
import ResumePreviewOutlet from "./ResumePreviewOutlet.vue";
import ChatPendingAction from "./ChatPendingAction.vue";
import ChatComposerHost from "./ChatComposerHost.vue";
import ChatHeaderHost from "./ChatHeaderHost.vue";
import MatchReportCards from "./MatchReportCards.vue";
import { rematch } from "./rematch";
import { GENERAL_RESUME_PROMPT, regenerateResume } from "./regenerate-resume";
import { translateSentences } from "../i18n/host-sentences";
import { publishComposerDraft } from "../chat/composer-draft-channel";
import { artifactsWithCurrentNames } from "../resume-workspace/artifacts-with-current-names";
import { editSentMessage } from "../chat/edit-sent-message";
import { unansweredMessage } from "../chat/chat-session-helpers";
import { terminalActions } from "../chat/continue-request";
import { polishUnanswered } from "../resume-workspace/polish-resume";
import { buildMatchReportResumeInstruction } from "../../../../job-assets/match-report-resume-instruction";
const props = defineProps<{
  shell: AppShell;
  composerDisabled?: boolean;
  composerGuided?: boolean;
  composerGuidedText?: string | undefined;
  composerGuidedHighlight?: boolean;
}>();
defineEmits<{
  apply: [jdId: string];
  composerFocus: [];
  composerSend: [text: string];
}>();
const emptyStages = useEmptyStateStages();
const {
  activeArtifactType,
  activeJd,
  activeMatchReport,
  approvalBusy,
  artifactOpen,
  conversationAttachment,
  current,
  draftCloudState,
  fillProgress,
  jdArtifacts,
  openExperienceImportResult,
  openJdPanel,
  openPrimaryView,
  openResumeDraft,
  openTracker, importDeliveryResumeFile,
  pendingApproval,
  resolveApproval,
  resumeWorkspace,
  retry,
  runError,
  running,
  scroller,
  send,
  streamingText,
  toggleBrowser,
  toolRuns,
} = props.shell;
const resumeCards = computed(() => artifactsWithCurrentNames(current.value?.resumeArtifacts ?? [], resumeWorkspace.drafts.value));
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
  if (terminal.status === "usable") return Boolean(resumeWorkspace.activeDraft.value?.deliveryManifest);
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
const { elapsed: streamingElapsed } = useStreamingElapsed(props.shell.running);
function sendRequest(text: string): void { void send(translateSentences(text)); }
const { continueLastRun, restartLastRun } = terminalActions({ polishing: () => polishUnanswered(current.value, props.shell.referenceOf),
  lastRun: () => current.value?.lastRun, unanswered: () => unanswered.value, resumeTask: props.shell.resumeTask, retry, sendRequest });
</script>
<template>
      <ChatHeaderHost :shell="shell" @apply="$emit('apply', $event)" />
      <div class="workspace-body">
        <section class="chat-pane">
          <div ref="scroller" class="message-scroller">
            <div v-if="current" class="message-stream">
              <EmptyState
                v-if="current.messages.length === 0 && !running && !pendingApproval"
                :stage="emptyStages.stage.value"
                @draft-prompt="publishComposerDraft"
                @use-prompt="send"
                @open-experiences="openPrimaryView('experiences')"
                @open-library="openPrimaryView('library')"
                @open-tracker="openTracker"
                @open-browser="toggleBrowser"
                @import-resume="conversationAttachment.select" @save-delivery-resume="importDeliveryResumeFile"
              />
              <template v-for="message in messagesWithLiveStatus" :key="message.id">
                <ChatMessageView :message="message" :editable="message.id === editableId" @edit="editMessage(message)" />
                <ResumeArtifactCard
                  v-for="artifact in resumeCards.filter(
                    (item) => item.anchorMessageId === message.id,
                  )"
                  :key="artifact.artifactId"
                  :artifact="artifact"
                  :cloud-state="draftCloudState(artifact.artifactId)"
                  @open="openResumeDraft"
                />
                <JdArtifactCard
                  v-for="jdArtifact in jdArtifacts.filter(
                    (item) => item.anchorMessageId === message.id,
                  )"
                  :key="jdArtifact.proposalId"
                  :artifact="jdArtifact"
                  @open="openJdPanel"
                />
                <MatchReportCards :shell="shell" :message-id="message.id" />
                <ApprovalResults :results="current.approvalResults?.filter((item) => item.anchorMessageId === message.id) ?? []" />
                <ExperienceImportResultCard
                  v-for="artifact in current.experienceImportArtifacts.filter(
                    (item) => item.anchorMessageId === message.id,
                  )"
                  :key="artifact.proposalId"
                  :artifact="artifact"
                  @open="openExperienceImportResult(current.id, $event)"
                  @generate-general="sendRequest(GENERAL_RESUME_PROMPT)"
                />
              </template>
              <ChatRunTerminal v-if="showRunTerminal" :terminal="current.lastRun!" @continue="continueLastRun" @restart="restartLastRun" @regenerate="regenerateResume(shell, current.lastRun!)" @open-draft="openResumeDraft" />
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
              <ResumeArtifactCard
                v-for="artifact in resumeCards.filter(
                  (item) => !item.anchorMessageId,
                )"
                :key="artifact.artifactId"
                :artifact="artifact"
                :cloud-state="draftCloudState(artifact.artifactId)"
                @open="openResumeDraft"
              />
              <JdArtifactCard
                v-for="jdArtifact in jdArtifacts.filter(
                  (item) => !item.anchorMessageId,
                )"
                :key="jdArtifact.proposalId"
                :artifact="jdArtifact"
                @open="openJdPanel"
              />
              <MatchReportCards :shell="shell" />
              <ExperienceImportResultCard
                v-for="artifact in current.experienceImportArtifacts.filter(
                  (item) => !item.anchorMessageId,
                )"
                :key="artifact.proposalId"
                :artifact="artifact"
                @open="openExperienceImportResult(current.id, $event)"
                @generate-general="sendRequest(GENERAL_RESUME_PROMPT)"
              />
              <ChatRunError v-if="runError" :message="runError" :can-retry="unanswered && !running" @retry="retry" />
              <ChatPendingAction
                v-if="pendingApproval"
                :request="pendingApproval"
                :busy="approvalBusy"
                @decide="resolveApproval"
              />
              <FillProgressCard
                :records="fillProgress.records.value"
                :reviewing="fillProgress.reviewing.value"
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
        />
        <MatchReportPanel
          v-else-if="artifactOpen && activeArtifactType === 'match' && activeMatchReport"
          :data="activeMatchReport"
          :busy="running"
          @rematch="rematch(shell, activeMatchReport)"
          @generate="send(
            translateSentences(buildMatchReportResumeInstruction(activeMatchReport.jdTitle)),
            undefined,
            { action: 'generate', jdId: activeMatchReport.jdId, title: activeMatchReport.jdTitle },
          )"
        />
      </div>
</template>
