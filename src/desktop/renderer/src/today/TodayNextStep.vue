<script setup lang="ts">
import { Check } from "@lucide/vue";
import { computed } from "vue";

import type { TodaySetup, TodayStep } from "./today-next-step";

const props = defineProps<{ step: TodayStep; setup: TodaySetup }>();
defineEmits<{ go: [] }>();

/** Until something was sent the way there is worth seeing whole. */
const stages = computed(() => props.setup.hasApplications ? [] : [
  { text: "连接模型", done: props.setup.aiReady },
  { text: "放进简历", done: props.setup.hasResume },
  { text: "找到岗位", done: props.setup.hasJobs },
  { text: "投出第一份", done: false },
]);
</script>

<template>
  <section class="today-next" :aria-label="$t('下一步')">
    <div>
      <h2>{{ step.title }}</h2>
      <p v-if="step.detail">{{ step.detail }}</p>
    </div>
    <button type="button" class="primary-button" data-testid="today-next-button" @click="$emit('go')">{{ step.button }}</button>
    <ol v-if="stages.length" class="today-stages">
      <li v-for="stage in stages" :key="stage.text" :class="{ done: stage.done }">
        <Check v-if="stage.done" :size="13" aria-hidden="true" />
        <span>{{ $t(stage.text) }}</span><span v-if="stage.done" class="sr-only">{{ $t('已完成') }}</span>
      </li>
    </ol>
  </section>
</template>
