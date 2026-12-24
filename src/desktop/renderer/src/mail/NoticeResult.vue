<script setup lang="ts">
import { Info, TriangleAlert } from "@lucide/vue";
import { computed } from "vue";

import type { NoticeCheckView } from "@desktop/types";
import { approvalFieldValue } from "../app/approval-field-value";
import DialogSelect from "../components/DialogSelect.vue";
import { translateSentences } from "../i18n/host-sentences";
import { translate } from "../i18n/locale";
import { NEW_APPLICATION } from "./use-notice-check";

const props = defineProps<{
  view: NoticeCheckView; choice: string; companyName: string; roleName: string; disabled: boolean;
}>();
defineEmits<{ choose: [value: string]; rename: [field: "companyName" | "roleName", value: string] }>();

const DOUBTS = {
  kind: "没有认出这是哪种通知，请交给 Agent 来读。",
  time: "时间没有写清楚，或者不止一个，请交给 Agent 来读。",
  length: "内容太长，请交给 Agent 来读，或只留下通知本身。",
  round: "这条投递有不止一场面试，请交给 Agent 确认是哪一场。",
} as const;

const options = computed(() => props.view.recognized ? [
  ...props.view.applications.map((item) => ({ value: item.id, label: `${item.companyName} · ${item.roleName}` })),
  { value: NEW_APPLICATION, label: translate("还没有记录，添加一条投递") },
] : []);
</script>

<template>
  <p v-if="!view.recognized" class="loop-rule notice-doubt" role="status">
    <Info :size="15" aria-hidden="true" /><span>{{ $t(DOUBTS[view.doubt]) }}</span>
  </p>
  <section v-else class="notice-result" role="status" :aria-label="$t('认出的内容')">
    <label><span>{{ $t('哪一条投递') }}</span>
      <DialogSelect :model-value="choice" :options="options" :disabled="disabled" :aria-label="$t('哪一条投递')"
        :placeholder="$t('选一条投递')" @update:model-value="$emit('choose', $event)" /></label>
    <div v-if="choice === NEW_APPLICATION" class="loop-two-column">
      <label><span>{{ $t('公司') }}</span>
        <input :value="companyName" maxlength="200" :disabled="disabled" data-testid="notice-company"
          @input="$emit('rename', 'companyName', ($event.target as HTMLInputElement).value)"></label>
      <label><span>{{ $t('岗位') }}</span>
        <input :value="roleName" maxlength="200" :disabled="disabled" data-testid="notice-role"
          @input="$emit('rename', 'roleName', ($event.target as HTMLInputElement).value)"></label>
    </div>
    <dl v-if="view.update" class="approval-summary">
      <template v-for="field in view.update.facts" :key="field.label">
        <dt>{{ $t(field.label) }}</dt><dd>{{ approvalFieldValue(field) }}</dd>
      </template>
    </dl>
    <ul v-if="view.update?.warnings.length" class="approval-notes">
      <li v-for="warning in view.update.warnings" :key="warning">
        <TriangleAlert :size="14" aria-hidden="true" /><span>{{ $t(warning) }}</span></li>
    </ul>
    <p v-if="view.problem" class="notice-problem">{{ translateSentences(view.problem) }}</p>
  </section>
</template>

<style scoped>
.notice-doubt { display: flex; align-items: flex-start; gap: 8px; font-size: .8125rem; }
.notice-doubt svg { flex: none; margin-top: 2px; }
.notice-result { display: grid; gap: 14px; padding: 14px; border: 1px solid var(--border); border-radius: 12px; }
.notice-result label { display: grid; gap: 6px; color: var(--text-soft); font-size: .8125rem; }
.notice-result .approval-summary, .notice-result .approval-notes { margin: 0; }
.notice-problem { margin: 0; color: var(--text-soft); font-size: .8125rem; }
</style>
