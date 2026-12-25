<script setup lang="ts">
import type { JobPageLink } from "@desktop/types";
import { useJdBatch } from "../job-assets/use-jd-batch";
import { OPENING_IN_BACKGROUND } from "../job-assets/use-job-page-opening";

const props = defineProps<{ links: readonly JobPageLink[]; reading: boolean }>();
const emit = defineEmits<{ choose: [index: number]; saved: [] }>();
const { ticked, states, saving, result, opening, open, chosen, all, done, toggle, toggleAll, save, cancel } = useJdBatch(() => props.links, () => emit("saved"));

const place = ({ company, location }: JobPageLink): string => [company, location].filter(Boolean).join(" · ");
</script>

<template>
  <div class="jd-batch">
    <label class="jd-batch-all">
      <input type="checkbox" :checked="all" :disabled="saving || !open.length" @change="toggleAll" />{{ $t('全选') }}
    </label>
    <ul class="jd-source-choices app-scrollbar" :aria-label="$t('选择岗位')">
      <li v-for="(item, index) in links" :key="item.url" class="jd-batch-row">
        <input type="checkbox" :checked="ticked.has(item.url) && !done(item.url)" :disabled="saving || done(item.url)" :aria-label="$tf('选中“{title}”', { title: item.title })" @change="toggle(item.url)" />
        <button type="button" :disabled="reading || saving" :title="$t('先看内容再保存')" @click="emit('choose', index)">
          <span>{{ item.title }}</span><small v-if="place(item)">{{ place(item) }}</small>
        </button>
        <span v-if="done(item.url)" class="jd-batch-state">{{ $t('已保存') }}</span>
        <span v-else-if="states.get(item.url) === 'failed'" class="jd-batch-state failed">{{ $t('没有存上') }}</span>
      </li>
    </ul>
    <p v-if="saving && opening.size" class="jd-page-note" role="status">{{ $t(OPENING_IN_BACKGROUND) }}</p>
    <div class="jd-batch-actions">
      <button v-if="saving" class="secondary-button" type="button" @click="cancel">{{ $t('取消读取') }}</button>
      <button class="secondary-button" type="button" :disabled="saving || reading || !chosen.length" @click="save">
        {{ saving ? $t('正在保存…') : chosen.length ? $tf('保存选中的 {count} 个', { count: chosen.length }) : $t('保存选中的岗位') }}
      </button>
      <span role="status">{{ result }}</span>
    </div>
  </div>
</template>
