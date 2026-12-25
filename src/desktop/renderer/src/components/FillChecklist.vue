<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { CheckCircle, CircleAlert, XCircle } from "@lucide/vue";
import type { BrowserFillLeftView, BrowserFillRecordView } from "@desktop/types";
import { translate, translateFormat } from "../i18n/locale";

/** What was filled and what is left for the user; a line leads to its place on the page. */
const props = defineProps<{
  records: BrowserFillRecordView[];
  left: BrowserFillLeftView[];
  reviewing: boolean;
  done?: boolean;
  reveal: (fillId: string) => Promise<boolean>;
}>();

const gone = ref(false);
watch(() => [props.records, props.left], () => { gone.value = false; });
const open = computed(() => !props.done || !props.left.length);

async function show(fillId: string | undefined): Promise<void> {
  if (fillId) gone.value = !await props.reveal(fillId);
}

const REASONS = {
  open: "必填，还空着", missed: "没填上", changed: "网页改过，请核对", decide: "要你自己决定", kept: "原来就有内容，没有改",
  yours: "只能你自己填", empty: "还空着",
} as const;

function why(item: BrowserFillLeftView): string {
  if (item.personal) return translate("只能你自己填");
  return translate(REASONS[item.reason ?? "open"] ?? REASONS.open);
}

function state(record: BrowserFillRecordView): string {
  if (record.decision === "accepted") return translate("已接受");
  if (record.decision === "rejected") return translate("已拒绝");
  return translate(props.reviewing ? "待审核" : "已填进网页，未核对");
}
</script>

<template>
  <section v-if="left.length" class="fill-list" :aria-label="$t('留给你的')">
    <h4>{{ translateFormat("留给你的 {count} 项", { count: left.length }) }}</h4>
    <ul>
      <li v-for="item in left" :key="item.fillId ?? item.label">
        <button type="button" class="fill-line" :disabled="!item.fillId" :title="$t('在网页上找到这一项')" @click="show(item.fillId)">
          <span class="fill-label">{{ item.label || $t('未命名字段') }}</span>
          <span class="fill-note">{{ why(item) }}</span>
        </button>
      </li>
    </ul>
  </section>

  <details v-if="records.length" class="fill-list" :open="open">
    <summary>{{ translateFormat("填了 {count} 项", { count: records.length }) }}</summary>
    <ul>
      <li v-for="record in records" :key="record.fillId">
        <button type="button" class="fill-line" :title="$t('在网页上找到这一项')" @click="show(record.fillId)">
          <span class="fill-label">{{ record.label || $t('未命名字段') }}</span>
          <span class="fill-value" :data-decision="record.decision">
            {{ record.writtenValue }}<em v-if="record.problem">{{ translateFormat("页面提示：{problem}", { problem: record.problem }) }}</em>
          </span>
          <span class="fill-note" :data-decision="record.decision">
            <CheckCircle v-if="record.decision === 'accepted'" :size="14" :stroke-width="1.8" aria-hidden="true" />
            <XCircle v-else-if="record.decision === 'rejected'" :size="14" :stroke-width="1.8" aria-hidden="true" />
            <CircleAlert v-else :size="14" :stroke-width="1.8" aria-hidden="true" />
            {{ state(record) }}
          </span>
        </button>
      </li>
    </ul>
  </details>

  <p v-if="gone" class="fill-gone" role="status">{{ $t('这一项已经不在打开的页面上。') }}</p>
  <p v-if="done" class="fill-gone">{{ $t('提交、投递和勾选声明由你自己点。') }}</p>
</template>

<style scoped>
.fill-list h4, .fill-list summary { margin: 0 0 6px; font-size: 13px; font-weight: 600; }
.fill-list summary { cursor: pointer; }
.fill-list ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px; max-height: 240px; overflow-y: auto; }
.fill-line { display: flex; align-items: center; gap: 10px; width: 100%; padding: 6px 8px; border: 0; border-radius: 8px;
  background: var(--bg); color: var(--text); font: inherit; text-align: left; cursor: pointer; }
.fill-line:hover:not(:disabled) { background: color-mix(in srgb, var(--text) 8%, var(--bg)); }
.fill-line:disabled { cursor: default; }
.fill-label, .fill-value { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.fill-label { flex: 1; min-width: 0; }
.fill-value { flex: 1.5; min-width: 0; color: var(--text-soft); }
.fill-value[data-decision="rejected"] { text-decoration: line-through; }
.fill-value em { margin-left: 8px; color: var(--warning); font-style: normal; }
.fill-note { display: inline-flex; flex: none; align-items: center; gap: 4px; font-size: 12px; color: var(--muted); }
.fill-note[data-decision="accepted"] { color: var(--success); }
.fill-note[data-decision="rejected"] { color: var(--danger); }
.fill-gone { margin: 0; color: var(--muted); font-size: 12px; }
</style>
