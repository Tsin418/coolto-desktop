<script setup lang="ts">
import { Check, Copy, Pencil, Trash2 } from "@lucide/vue";
import { computed, onBeforeUnmount, ref } from "vue";
import type { CommonAnswer } from "@desktop/types";
import IconButton from "../components/IconButton.vue";
import { announce } from "../lib/announce";
import { shortDate } from "../lib/short-date";
import { translate } from "../i18n/locale";

const props = defineProps<{ item: CommonAnswer; disabled: boolean }>();
defineEmits<{ edit: []; remove: [] }>();

/** About five lines; longer answers open on demand so the list stays a list. */
const LONG = 220;
const open = ref(false);
const copied = ref(false);
const copyFailed = ref(false);
const isLong = computed(() => props.item.answer.length > LONG || props.item.answer.split("\n").length > 5);
let timer: ReturnType<typeof setTimeout> | undefined;
onBeforeUnmount(() => clearTimeout(timer));

async function copy(): Promise<void> {
  clearTimeout(timer);
  try {
    await navigator.clipboard.writeText(props.item.answer);
    copyFailed.value = false; copied.value = true;
    announce(translate("已复制"));
    timer = setTimeout(() => { copied.value = false; }, 1600);
  } catch { copyFailed.value = true; }
}
</script>

<template>
  <li class="answer-card" :data-answer-id="item.id">
    <div class="answer-card-heading">
      <h4>{{ item.question }}</h4>
      <div class="answer-card-actions">
        <button class="small-secondary-button icon-label" type="button" :aria-label="$tf('复制「{question}」的回答', { question: item.question })" @click="copy">
          <Check v-if="copied" :size="14" aria-hidden="true" /><Copy v-else :size="14" aria-hidden="true" />
          <span>{{ $t(copied ? '已复制' : '复制') }}</span>
        </button>
        <IconButton :icon="Pencil" :size="15" :label="$tf('修改「{question}」', { question: item.question })" :disabled="disabled" @click="$emit('edit')" />
        <IconButton :icon="Trash2" :size="15" :label="$tf('删除「{question}」', { question: item.question })" :disabled="disabled" @click="$emit('remove')" />
      </div>
    </div>
    <p class="answer-card-text" :class="{ clamped: isLong && !open }">{{ item.answer }}</p>
    <button v-if="isLong" class="answer-more" type="button" :aria-expanded="open" @click="open = !open">{{ $t(open ? '收起' : '展开全文') }}</button>
    <p class="answer-card-meta">
      <span v-if="item.copyOnly" class="answer-copy-only">{{ $t('只供你自己复制') }}</span>
      <span v-if="item.expired" class="answer-expired">{{ $t('已过期，填表时不再使用；保存一次即可继续使用') }}</span>
      <span v-if="item.siteScope?.length">{{ $tf('只用于 {sites}', { sites: item.siteScope.join(' · ') }) }}</span>
      <span>{{ $tf('{date} 更新', { date: shortDate(item.updatedAt) }) }}</span>
    </p>
    <p v-if="copyFailed" class="form-error" role="alert">{{ $t('没能复制，请选中文字后手动复制。') }}</p>
  </li>
</template>
