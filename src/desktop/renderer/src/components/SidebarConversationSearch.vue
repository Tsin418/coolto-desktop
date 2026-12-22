<script setup lang="ts">
import { Search, X } from "@lucide/vue";
import { nextTick, ref } from "vue";

import { isImeComposing } from "../lib/ime-keyboard";

const query = defineModel<string>({ required: true });
const emit = defineEmits<{ openFirst: []; enterList: [] }>();
const open = ref(false);
const field = ref<HTMLInputElement>();
const toggle = ref<HTMLButtonElement>();

async function show(): Promise<void> {
  if (open.value) return close();
  open.value = true;
  await nextTick();
  field.value?.focus();
}

function close(): void {
  query.value = "";
  open.value = false;
  toggle.value?.focus();
}

function clear(): void {
  query.value = "";
  field.value?.focus();
}

function onKeydown(event: KeyboardEvent): void {
  if (isImeComposing(event)) return;
  if (event.key === "Escape") close();
  else if (event.key === "Enter") emit("openFirst");
  else if (event.key === "ArrowDown") emit("enterList");
  else return;
  event.preventDefault();
}

defineExpose({ focus: () => field.value?.focus() });
</script>

<template>
  <div class="conversation-heading">
    <p class="section-label">{{ $t('对话历史') }}</p>
    <button
      ref="toggle"
      class="conversation-search-toggle"
      type="button"
      :aria-label="$t('搜索对话')"
      :title="$t('搜索对话')"
      :aria-expanded="open"
      @click="show"
    >
      <Search :size="13" :stroke-width="1.9" aria-hidden="true" />
    </button>
  </div>
  <label v-if="open" class="conversation-search">
    <Search :size="13" aria-hidden="true" />
    <input
      ref="field"
      v-model="query"
      type="text"
      maxlength="200"
      :placeholder="$t('搜索标题或聊天内容')"
      :aria-label="$t('搜索对话')"
      @keydown="onKeydown"
    />
    <button v-if="query" type="button" :aria-label="$t('清除搜索')" :title="$t('清除搜索')" @click="clear">
      <X :size="13" aria-hidden="true" />
    </button>
  </label>
</template>
