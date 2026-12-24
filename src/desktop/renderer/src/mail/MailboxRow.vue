<script setup lang="ts">
import { CircleCheck, LoaderCircle, RefreshCw, TriangleAlert, Unplug } from "@lucide/vue";
import { computed, ref } from "vue";

import type { MailboxView } from "@desktop/types";
import { translate, translateFormat } from "../i18n/locale";
import { timeLabel } from "../today/today-text";
import { LOOK_PROBLEMS, MAILBOX_GUIDES } from "./mailbox-guides";

const props = defineProps<{ mailbox: MailboxView; checking: boolean }>();
const emit = defineEmits<{ check: []; renew: []; disconnect: [] }>();
const confirming = ref(false);
const status = computed(() => {
  const { lastCheckedAt, problem } = props.mailbox;
  if (props.checking) return translate("正在看新邮件…");
  if (problem) return translate(LOOK_PROBLEMS[problem]);
  return lastCheckedAt ? translateFormat("{time} 看过", { time: timeLabel(Date.parse(lastCheckedAt), Date.now()) }) : translate("还没有看过");
});

function disconnect(): void {
  if (confirming.value) emit("disconnect");
  confirming.value = !confirming.value;
}
</script>

<template>
  <div class="mailbox-row" role="group" :aria-label="mailbox.address">
    <span class="mailbox-state">
      <strong>{{ mailbox.address }}</strong>
      <small :class="{ attention: mailbox.problem && !checking }" role="status">
        <LoaderCircle v-if="checking" class="spin" :size="13" aria-hidden="true" />
        <TriangleAlert v-else-if="mailbox.problem" :size="13" aria-hidden="true" />
        <CircleCheck v-else :size="13" aria-hidden="true" />{{ $t(MAILBOX_GUIDES[mailbox.service].name) }} · {{ status }}</small>
    </span>
    <span class="mailbox-actions">
      <button v-if="mailbox.stopped" class="secondary-button" type="button" @click="emit('renew')">{{ $t('更换授权码') }}</button>
      <button class="secondary-button" type="button" :disabled="checking" data-testid="mailbox-check" @click="emit('check')">
        <RefreshCw :size="14" aria-hidden="true" />{{ $t(mailbox.stopped ? '再试一次' : '现在看一下') }}</button>
      <button class="secondary-button" type="button" :title="$t('同时删除保存的授权码和从这个邮箱发现的通知')" data-testid="mailbox-disconnect"
        @blur="confirming = false" @click="disconnect">
        <Unplug :size="14" aria-hidden="true" />{{ $t(confirming ? '再次确认断开' : '断开') }}</button>
    </span>
  </div>
</template>

<style scoped>
.mailbox-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 12px;
  padding: 10px 0; border-top: 1px solid var(--border); }
.mailbox-state { display: grid; gap: 2px; min-width: 0; font-size: 12.5px; overflow-wrap: anywhere; }
.mailbox-state small { display: inline-flex; align-items: center; gap: 4px; color: var(--muted); font-size: 12px; }
.mailbox-state small svg { flex: none; }
.mailbox-state small.attention { color: var(--text); }
.mailbox-state small.attention svg { color: var(--warning); }
.mailbox-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.mailbox-actions .secondary-button { gap: 5px; }
</style>
