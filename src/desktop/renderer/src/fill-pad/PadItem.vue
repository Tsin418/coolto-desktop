<script setup lang="ts">
import { Check, Copy, Eye, EyeOff } from "@lucide/vue";
import { computed } from "vue";

import { formatDate } from "../../../../fill-pad/date-styles";
import type { FillPadItem } from "../../../shared/types/fill-pad";
import { translate } from "../i18n/locale";
import type { FillPad } from "./use-fill-pad";

/** One thing a form asks for. A click copies it and the keyboard moves on to the next one. */
const props = defineProps<{ item: FillPadItem; pad: FillPad; label: string }>();
const { copied, copy, dateStyle, reveal, shown, step } = props.pad;
const done = computed(() => copied.has(props.item.id));
const open = computed(() => shown.get(props.item.id));
const value = computed(() => {
  if (props.item.covered) return open.value ?? "••••••";
  // Blank lines would use up the two lines that are shown.
  return props.item.date ? formatDate(props.item.value!, dateStyle.value) : props.item.value!.replace(/\n{2,}/gu, "\n");
});
const press = (event: Event): void => void copy(props.item.id, translate(props.label), event.currentTarget as HTMLElement);
const move = (event: Event, by: number): void => step(event.currentTarget as HTMLElement, by);
</script>

<template>
  <li class="pad-item" :class="{ copied: done }">
    <button type="button" class="pad-copy" data-pad-copy :data-pad-id="item.id" @click="press"
      @keydown.down.prevent="move($event, 1)" @keydown.up.prevent="move($event, -1)">
      <span class="pad-label">{{ label }}<span v-if="done" class="pad-done">{{ $t('已复制') }}</span></span>
      <span class="pad-value" :class="{ covered: item.covered && !open }">{{ value }}</span>
      <component :is="done ? Check : Copy" class="pad-mark" :size="14" aria-hidden="true" />
    </button>
    <button v-if="item.covered" type="button" class="icon-button pad-eye" :aria-pressed="Boolean(open)"
      :aria-label="$tf(open === undefined ? '显示“{label}”' : '遮住“{label}”', { label })"
      :title="$t(open === undefined ? '显示' : '遮住')" @click="reveal(item.id)">
      <component :is="open === undefined ? Eye : EyeOff" :size="14" aria-hidden="true" />
    </button>
  </li>
</template>
