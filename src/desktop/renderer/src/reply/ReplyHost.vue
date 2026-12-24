<script setup lang="ts">
import { nextTick, onBeforeUnmount, shallowRef } from "vue";

import type { DesktopApi } from "@desktop/types";
import { publishComposerDraft } from "../chat/composer-draft-channel";
import { onOpenReply, type ReplyRequest } from "./open-reply";
import ReplyDialog from "./ReplyDialog.vue";

const props = defineProps<{
  api: DesktopApi;
  /** Opens a new chat; false when the user stays where they are. */
  newChat: () => Promise<boolean>;
}>();
const emit = defineEmits<{ /** To the page that lists the mail found. */ mail: [] }>();
const request = shallowRef<ReplyRequest & { opened: number }>();
let opened = 0;
onBeforeUnmount(onOpenReply((next) => { request.value = { ...next, opened: opened += 1 }; }));

function check(): void {
  request.value = undefined;
  emit("mail");
}

/** The text waits in the message box: the model is asked only when the user sends it. */
async function revise(text: string): Promise<void> {
  if (!await props.newChat()) return;
  request.value = undefined;
  await nextTick();
  publishComposerDraft(text);
}
</script>

<template>
  <ReplyDialog v-if="request" :key="request.opened" :api="api" :request="request" @close="request = undefined"
    @revise="revise" @check="check" />
</template>
