<script setup lang="ts">
import { computed, ref } from "vue";
import type { TrackerChildProposal } from "@desktop/types";
import { PROPOSAL_TITLES } from "../tracker/tracker-child-labels";
import { childSummary } from "../tracker/tracker-child-summary";
import CalendarEventRemovalField from "./CalendarEventRemovalField.vue";

const props = defineProps<{
  proposal: TrackerChildProposal;
  /** Company and role of the application this belongs to. */
  subject?: string | undefined;
  /** The interview being deleted has an event in the system calendar. */
  linkedEvent?: boolean;
  busy?: boolean;
  error?: string | undefined;
}>();
defineEmits<{ close: []; confirm: [removeEvents: boolean] }>();
const rows = computed(() => childSummary(props.proposal));
const deleting = computed(() => props.proposal.mutation === "delete");
const removeEvents = ref(true);
</script>

<template>
  <div class="dialog-backdrop" @mousedown.self="!busy && $emit('close')">
    <section class="dialog-card tracker-child-proposal" role="dialog" aria-modal="true" :aria-label="$t('确认投递修改')">
      <h2>{{ PROPOSAL_TITLES[`${proposal.mutation}_${proposal.entityKind}`] }}</h2>
      <p v-if="subject">{{ subject }}</p>
      <dl class="app-scrollbar">
        <div v-for="row in rows" :key="row.label">
          <dt>{{ row.label }}</dt>
          <dd><del v-if="row.before">{{ row.before }}</del>{{ row.value }}</dd>
        </div>
      </dl>
      <p v-if="deleting">{{ $t('删除后不能恢复；投递记录和其他内容不受影响。') }}</p>
      <CalendarEventRemovalField
        v-if="deleting && proposal.entityKind === 'interview'"
        v-model="removeEvents"
        :events="linkedEvent ? 1 : 0"
      />
      <p v-if="error" class="tracker-dialog-error" role="alert">{{ error }}</p>
      <div class="dialog-actions">
        <button class="secondary-button" type="button" :disabled="busy" @click="$emit('close')">{{ $t('返回检查') }}</button>
        <button class="primary-button" :class="{ danger: deleting }" type="button" :disabled="busy" @click="$emit('confirm', removeEvents)">
          {{ busy ? $t('正在保存…') : deleting ? $t('确认删除') : $t('确认并保存') }}
        </button>
      </div>
    </section>
  </div>
</template>
