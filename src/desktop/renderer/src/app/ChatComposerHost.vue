<script setup lang="ts">
import { watch } from "vue";

import type { ResumeChatReference } from "@desktop/types";
import Composer from "../components/Composer.vue";
import ComposerPageNotice from "../components/ComposerPageNotice.vue";
import ComposerPictureNotice from "../components/ComposerPictureNotice.vue";
import ComposerQuickActions from "../components/ComposerQuickActions.vue";
import { openSettings } from "../settings/open-settings";
import { publishComposerDraft } from "../chat/composer-draft-channel";
import { focusComposer } from "./focus-composer";
import { ipcErrorText } from "./ipc-error-text";
import { droppedMail, isMailFile } from "../mail/mail-file";
import { translate } from "../i18n/locale";
import { labelled } from "../chat/request-label";
import { openFillChat } from "../chat/fill-chat";
import { useComposerPageHandoff } from "../chat/use-composer-page-handoff";
import { isPictureFile, usePictureText } from "../chat/use-picture-text";
import type { AppShell } from "./use-app-shell";
import ChatJobDialogs from "./ChatJobDialogs.vue";
import type { ChatJobs } from "./use-chat-jobs";

const props = defineProps<{
  shell: AppShell;
  jobs: ChatJobs;
  modelMissing?: boolean;
  /** A file that came without a word, once it is attached. */
  droppedFile?: ((alone: () => boolean) => unknown) | undefined;
  disabled?: boolean;
  guided?: boolean;
  guidedText?: string | undefined;
  guidedHighlight?: boolean;
}>();

const emit = defineEmits<{
  guidedFocus: [];
  guidedSend: [text: string];
}>();

const {
  conversationAttachment,
  cloudCopyRequested,
  clearResumeOperationContext,
  desktopApi,
  requestCloudResumeCopy,
  resumeOperationContext,
  running,
} = props.shell;

const { job } = props.jobs;

const { held: heldPage, drop: dropHeldPage } = useComposerPageHandoff({
  draft: publishComposerDraft,
  analyze: (text) => { void props.shell.send(text, undefined, undefined, true); },
  blocked: () => Boolean(props.disabled || props.guided || props.shell.answering.value),
  filledHere: () => props.shell.fillProgress.filledIn.value === props.shell.current.value?.id,
  openFillChat: (page) => openFillChat({
    list: () => props.shell.conversations.value,
    currentId: () => props.shell.current.value?.id,
    isEmpty: () => !props.shell.current.value?.messages.length,
    open: (id) => props.shell.selectChat(id),
    create: () => props.shell.createChat(),
  }, page),
  notOpened: () => props.shell.reportError(translate("没能打开填表的对话，什么都没有填。请再点一次「帮我填这张表」。")),
});

const pictures = usePictureText(() => props.shell.current.value?.id);
const { error: pictureError, notice: pictureNotice, reading: readingPicture } = pictures;

watch(conversationAttachment.picture, (picture) => {
  if (picture) void pictures.read(picture);
  conversationAttachment.picture.value = undefined;
});

/** A mail or a picture becomes text the user can read and shorten before sending it. */
async function selectFile(file: File, others: number, alone = () => false): Promise<void> {
  if (props.guided) return;
  if (isPictureFile(file)) {
    conversationAttachment.error.value = undefined;
    return pictures.read(file, others);
  }
  pictures.moveOn();
  if (!isMailFile(file)) {
    await conversationAttachment.selectFile(file, others);
    // Only when this very file is attached: a refused one must not send the one before it.
    if (alone() && !conversationAttachment.error.value && conversationAttachment.attachment.value?.filename === file.name) {
      await props.droppedFile?.(alone);
    }
    return;
  }
  conversationAttachment.error.value = undefined;
  try {
    const mail = await droppedMail(desktopApi, file, others);
    publishComposerDraft(mail.text, { append: true });
    conversationAttachment.error.value = mail.notice;
  }
  catch (cause) { conversationAttachment.error.value = ipcErrorText(cause); }
}

/** The button is disabled while the file is read, so the focus would fall on the page. */
async function chooseAttachment(): Promise<void> {
  await conversationAttachment.select();
  await focusComposer();
}

async function send(text: string, reference?: ResumeChatReference): Promise<void> {
  pictures.moveOn();
  if (props.guided) {
    emit("guidedSend", text);
    return;
  }
  const about = job.value;
  job.value = undefined;
  if (about && !reference) {
    // The bubble keeps what was typed; only the chat is named after the job.
    labelled(text, { doing: "聊岗位", company: about.company, role: about.title });
  }
  const sent = await (about && !reference
    ? props.shell.send(text, undefined, { action: "discuss", jdId: about.jdId, title: about.title })
    : props.shell.send(text, reference));
  if (sent) return;
  // The message box was emptied already.
  publishComposerDraft(text, { append: true });
  job.value ??= about;
}
</script>

<template>
  <Composer
    :disabled="disabled"
    :running="running"
    :attachment="conversationAttachment.attachment.value"
    :attachment-busy="conversationAttachment.selecting.value"
    :attachment-error="conversationAttachment.error.value"
    :resume-context="resumeOperationContext"
    :cloud-copy-requested="cloudCopyRequested"
    :job="job"
    :guided="guided"
    :guided-text="guidedText"
    :guided-highlight="guidedHighlight"
    @focus="$emit('guidedFocus')"
    @send="send"
    @cancel="desktopApi.agent.cancel"
    @select-attachment="chooseAttachment"
    @select-attachment-file="selectFile"
    @remove-attachment="conversationAttachment.remove"
    @clear-resume-context="clearResumeOperationContext"
    @request-local-copy="requestCloudResumeCopy"
    @pick-job="jobs.picking.value = 'reference'"
    @clear-job="job = undefined"
    @job-step="job && jobs.step($event, job)"
  >
    <template v-if="!guided && !disabled" #above>
      <ComposerQuickActions
        :busy="running"
        :model-missing="modelMissing"
        @run="jobs.run"
        @connect-model="openSettings('ai')"
      />
    </template>
    <template #notice>
      <ComposerPageNotice :title="heldPage?.page.title" @cancel="dropHeldPage" />
      <ComposerPictureNotice
        :reading="readingPicture"
        :notice="pictureNotice"
        :error="pictureError"
        @cancel="pictures.cancel"
      />
    </template>
  </Composer>
  <ChatJobDialogs :shell="shell" :jobs="jobs" />
</template>
