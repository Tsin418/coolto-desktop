<script setup lang="ts">
import { MessageSquareReply } from "@lucide/vue";
import { onMounted, ref } from "vue";

import type { DesktopApi } from "@desktop/types";
import { openReply, type ReplyRequest } from "../reply/open-reply";
import { rememberSource } from "../reply/reply-memory";

/** After a message is saved: the answer it may be waiting for. */
/** `owed`: a reply that is waited for whatever the status of the application is. */
const props = defineProps<{ api: DesktopApi; applicationId: string; notice: string; owed?: ReplyRequest | undefined }>();
const emit = defineEmits<{ opened: [] }>();
const answerable = ref(false);

onMounted(async () => {
  void rememberSource(props.api, props.applicationId, props.notice);
  // A refusal asks for no answer, and neither does the receipt of an application.
  const status = await props.api.applications.get(props.applicationId).then((item) => item.status, () => undefined);
  answerable.value = Boolean(props.owed) || status === "screening" || status === "interviewing" || status === "offer";
});
function open(): void {
  const request = props.owed ?? { applicationId: props.applicationId, notice: props.notice };
  // The dialog goes first, so that the focus and the keys belong to the reply.
  emit("opened");
  openReply(request);
}
</script>

<template>
  <button v-if="answerable" class="secondary-button notice-reply" type="button" data-testid="notice-reply" @click="open">
    <MessageSquareReply :size="14" aria-hidden="true" />{{ $t('写回复') }}</button>
</template>

<style scoped>
.notice-reply { display: inline-flex; align-items: center; gap: 6px; }
</style>
