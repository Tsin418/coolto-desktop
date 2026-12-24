<script setup lang="ts">
import { watch } from "vue";

import type { ResumeChatReference } from "@desktop/types";
import Composer from "../components/Composer.vue";
import ComposerPageNotice from "../components/ComposerPageNotice.vue";
import ComposerPictureNotice from "../components/ComposerPictureNotice.vue";
import { publishComposerDraft } from "../chat/composer-draft-channel";
import { focusComposer } from "./focus-composer";
import { ipcErrorText } from "./ipc-error-text";
import { droppedMail, isMailFile } from "../mail/mail-file";
import { useComposerPageHandoff } from "../chat/use-composer-page-handoff";
import { isPictureFile, usePictureText } from "../chat/use-picture-text";
import type { AppShell } from "./use-app-shell";

const props = defineProps<{
  shell: AppShell;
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

const { held: heldPage, drop: dropHeldPage } = useComposerPageHandoff({
  draft: publishComposerDraft,
  analyze: (text) => { void props.shell.send(text, undefined, undefined, true); },
  blocked: () => Boolean(props.disabled || props.guided || props.shell.answering.value),
  filledHere: () => props.shell.fillProgress.filledIn.value === props.shell.current.value?.id,
});

const pictures = usePictureText(() => props.shell.current.value?.id);
const { error: pictureError, notice: pictureNotice, reading: readingPicture } = pictures;

watch(conversationAttachment.picture, (picture) => {
  if (picture) void pictures.read(picture);
  conversationAttachment.picture.value = undefined;
});

/** A mail or a picture becomes text the user can read and shorten before sending it. */
async function selectFile(file: File, others: number): Promise<void> {
  if (props.guided) return;
  if (isPictureFile(file)) {
    conversationAttachment.error.value = undefined;
    return pictures.read(file, others);
  }
  pictures.moveOn();
  if (!isMailFile(file)) return conversationAttachment.selectFile(file, others);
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

function send(text: string, reference?: ResumeChatReference): void {
  pictures.moveOn();
  if (props.guided) {
    emit("guidedSend", text);
    return;
  }
  void props.shell.send(text, reference);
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
  >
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
</template>
