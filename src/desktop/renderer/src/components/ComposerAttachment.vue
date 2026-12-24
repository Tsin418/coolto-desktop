<script setup lang="ts">
import { FileText, X } from "@lucide/vue";

import { attachmentStatus, fileSize } from "../attachments/attachment-formatters";
import type { AttachmentView } from "../attachments/use-conversation-attachment";

defineProps<{ attachment: AttachmentView; running?: boolean | undefined }>();
defineEmits<{ remove: [] }>();
</script>

<template>
  <div class="composer-attachment chrome-enter" data-testid="chat-composer-attachment">
    <FileText :size="16" :stroke-width="1.8" aria-hidden="true" />
    <span class="composer-attachment-copy">
      <span class="composer-attachment-name">{{ attachment.filename }}</span>
      <small>
        {{ $t('仅本机') }} · {{ fileSize(attachment.sizeBytes) }} ·
        <span :class="`attachment-status-${attachment.status}`">
          {{ attachmentStatus(attachment) }}
        </span>
      </small>
      <small v-if="attachment.message" class="composer-attachment-message">
        {{ attachment.message }}
      </small>
    </span>
    <button
      type="button"
      :aria-label="$t('移除附件')"
      :title="$t('移除附件')"
      :disabled="running"
      @click="$emit('remove')"
    >
      <X :size="14" :stroke-width="1.8" aria-hidden="true" />
    </button>
  </div>
</template>
