<script setup lang="ts">
import type { ApplicationWriteProposal } from "@desktop/types";
import ApplicationProposalSummary from "./ApplicationProposalSummary.vue";

defineProps<{
  proposal: ApplicationWriteProposal;
  busy?: boolean;
  error?: string | undefined;
}>();
defineEmits<{ close: []; confirm: [proposalId: string] }>();
</script>

<template>
  <div class="dialog-backdrop" @mousedown.self="$emit('close')">
    <section
      class="dialog-card tracker-create-dialog"
      role="dialog"
      aria-modal="true"
      :aria-label="$t('这个岗位已经有投递记录')"
    >
      <h2>{{ $t('这个岗位已经有投递记录') }}</h2>
      <p>{{ $t('保存后，这次投递也算在这个岗位下。确认是投了两次再保存。') }}</p>
      <ApplicationProposalSummary :proposal="proposal" />
      <p v-if="error" class="tracker-dialog-error" role="alert">{{ error }}</p>
      <div class="dialog-actions">
        <button class="secondary-button" type="button" :disabled="busy" @click="$emit('close')">
          {{ $t('返回修改') }}
        </button>
        <button
          class="primary-button"
          type="button"
          :disabled="busy"
          @click="$emit('confirm', proposal.id)"
        >
          {{ busy ? $t('正在保存…') : $t('仍要保存') }}
        </button>
      </div>
    </section>
  </div>
</template>
