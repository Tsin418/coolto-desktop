<script setup lang="ts">
import { ExternalLink } from "@lucide/vue";
import { nextTick, shallowRef, useTemplateRef, watch } from "vue";

import type { DesktopApi, HeldSubmissionDecision, HeldSubmissionView } from "@desktop/types";
import { useHeldSubmissions } from "./use-held-submissions";

const props = defineProps<{ api: DesktopApi }>();
const emit = defineEmits<{
  openPage: [url: string, tabId: string];
  /** How many there are, after every read. */
  count: [value: number];
}>();
const held = useHeldSubmissions(props.api);
watch(held.items, (items) => emit("count", items.length));
const asking = shallowRef<{ id: string; decision: HeldSubmissionDecision }>();
const confirmButton = useTemplateRef<HTMLButtonElement[]>("confirmButton");

const STATE_TEXT: Record<HeldSubmissionView["state"], string> = {
  site_unclear: "已点击提交，但没有看到网站的成功提示。请到网站核对。",
  user_submits: "这个网站由你自己点提交。提交后请在这里确认。",
  not_recorded: "已投递，但还没有写入投递追踪。",
};

async function ask(id: string, decision: HeldSubmissionDecision): Promise<void> {
  asking.value = { id, decision };
  await nextTick();
  confirmButton.value?.[0]?.focus();
}
async function confirm(): Promise<void> {
  const request = asking.value;
  if (!request) return;
  await held.resolve(request.id, request.decision);
  asking.value = undefined;
}
</script>

<template>
  <section v-if="held.items.value.length || held.recorded.value" class="held-submissions"
    :aria-label="$t('待核对的投递')">
    <p v-if="held.recorded.value" class="held-note" role="status">
      {{ $tf('已写入投递追踪：{job}', { job: held.recorded.value }) }}
    </p>
    <h2 v-if="held.items.value.length">{{ $t('待核对的投递') }}</h2>
    <p v-if="held.error.value" class="held-error" role="alert">{{ held.error.value }}</p>
    <div v-for="item in held.items.value" :key="item.id" class="held-row">
      <div class="held-copy">
        <strong>{{ item.company }} · {{ item.role }}</strong>
        <small>{{ item.resumeTitle }} · {{ new Date(item.startedAt).toLocaleString($locale()) }}</small>
        <p>{{ $t(STATE_TEXT[item.state]) }}</p>
      </div>
      <div v-if="asking?.id === item.id" class="held-actions" @keydown.esc.stop="asking = undefined">
        <span>{{ $t(asking.decision === 'submitted'
          ? '会为这次投递新建一条投递记录。'
          : '会关闭这一条。之后可以重新投递，提交前会再次请你确认。') }}</span>
        <button ref="confirmButton" type="button" class="held-primary" :disabled="Boolean(held.busyId.value)"
          @click="confirm">{{ $t(asking.decision === 'submitted' ? '确认已投递' : '确认未投递') }}</button>
        <button type="button" :disabled="Boolean(held.busyId.value)" @click="asking = undefined">{{ $t('取消') }}</button>
      </div>
      <div v-else class="held-actions">
        <button type="button" @click="emit('openPage', item.targetUrl, item.tabId)">
          <ExternalLink :size="14" aria-hidden="true" />{{ $t('打开页面') }}</button>
        <button type="button" @click="ask(item.id, 'submitted')">
          {{ $t(item.state === 'not_recorded' ? '写入投递追踪' : '已投递') }}</button>
        <button type="button" @click="ask(item.id, 'not_submitted')">{{ $t('标记为未投递') }}</button>
      </div>
    </div>
  </section>
</template>

<style scoped>
.held-submissions { display: grid; gap: 8px; max-height: 45vh; overflow: auto; padding: 14px 18px;
  border-bottom: 1px solid var(--border); }
.held-submissions h2 { margin: 0; font-size: 13px; }
.held-row { display: flex; flex-wrap: wrap; gap: 8px 18px; align-items: center; justify-content: space-between;
  padding: 10px 12px; border-radius: 9px; background: var(--surface); }
.held-copy { display: grid; gap: 3px; min-width: 0; flex: 1 1 280px; overflow-wrap: anywhere; }
.held-copy small, .held-copy p, .held-actions span { margin: 0; color: var(--muted); font-size: 12px; }
.held-actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.held-actions button { display: inline-flex; gap: 6px; align-items: center; padding: 7px 10px; border: 0;
  border-radius: 8px; background: var(--surface-strong); color: var(--text); font: inherit; font-size: 13px; cursor: pointer; }
.held-actions .held-primary { background: var(--text); color: var(--bg); }
.held-note { margin: 0; color: var(--text-soft); font-size: 12px; }
.held-error { margin: 0; color: var(--danger); font-size: 12px; }
</style>
