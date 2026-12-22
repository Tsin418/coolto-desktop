<script setup lang="ts">
import { computed, ref } from "vue";

import type { ApplicationStatus } from "@desktop/types";
import { canTransitionApplication } from "../../../../tracker/application-status";
import { useEscapeLayer } from "../composables/use-escape-layer";
import { translate } from "../i18n/locale";
import { STATUS_LABELS } from "../tracker/application-labels";
import type { StatusChangeRequest } from "../tracker/use-status-change";
import DialogSelect from "./DialogSelect.vue";

const props = defineProps<{
  request: StatusChangeRequest;
  busy?: boolean;
  error?: string | undefined;
}>();
const emit = defineEmits<{
  close: [];
  confirm: [target: ApplicationStatus, reason: string | null];
}>();

const from = props.request.application.status;
const target = ref<ApplicationStatus | "">(
  props.request.targets.length === 1 ? props.request.targets[0]! : "",
);
const reason = ref("");
const options = computed(() => [
  { value: "", label: translate("请选择状态") },
  ...props.request.targets.map((status) => ({ value: status, label: STATUS_LABELS[status] })),
]);
/** The menu's correction offers nothing else, so it says so before a choice was made. */
const correction = computed(() => target.value
  ? !canTransitionApplication(from, target.value)
  : props.request.targets.every((status) => !canTransitionApplication(from, status)));
const title = computed(() => translate(correction.value ? "更正投递状态" : "更新投递状态"));

useEscapeLayer(() => true, () => { if (!props.busy) emit("close"); }, { dialog: true });

function submit(): void {
  if (target.value) emit("confirm", target.value, reason.value.trim() || null);
}
</script>

<template>
  <div class="dialog-backdrop" @mousedown.self="!busy && $emit('close')">
    <form
      class="dialog-card tracker-transition-dialog"
      role="dialog"
      aria-modal="true"
      :aria-label="title"
      @submit.prevent="submit"
    >
      <h2>{{ title }}</h2>
      <p>{{ request.application.companyName }} · {{ request.application.roleName }}</p>
      <p v-if="request.targets.length === 1">{{ STATUS_LABELS[from] }} → {{ STATUS_LABELS[request.targets[0]!] }}</p>
      <label v-else class="tracker-dialog-field">
        <span>{{ $tf('从“{from}”改为', { from: STATUS_LABELS[from] }) }}</span>
        <DialogSelect v-model="target" :options="options" />
      </label>
      <p v-if="correction" class="tracker-child-hint">
        {{ $t('会记为一次更正：原来的状态仍保留在历史里。') }}
      </p>
      <label class="tracker-dialog-field">
        <span>{{ $t('说明（可选）') }}</span>
        <textarea v-model="reason" rows="3" maxlength="20000" />
      </label>
      <p v-if="error" class="tracker-dialog-error" role="alert">{{ error }}</p>
      <div class="dialog-actions">
        <button class="secondary-button" type="button" :disabled="busy" @click="$emit('close')">
          {{ $t('取消') }}
        </button>
        <button class="primary-button" type="submit" :disabled="busy || !target">
          {{ busy ? $t('正在更新…') : correction ? $t('确认更正') : $t('确认更新') }}
        </button>
      </div>
    </form>
  </div>
</template>
