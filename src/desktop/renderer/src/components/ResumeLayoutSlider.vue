<script setup lang="ts">
import { Minus, Plus } from "@lucide/vue";
import { computed, ref } from "vue";

/** One layout value of the resume: a slider that stops where the page would overflow. */
const props = defineProps<{
  label: string;
  decreaseLabel: string;
  increaseLabel: string;
  lowLabel: string;
  highLabel: string;
  value: number;
  minimum: number;
  /** The end of the scale. */
  limit: number;
  /** The largest value that still keeps one page. */
  maximum: number;
  disabled?: boolean;
}>();

const emit = defineEmits<{ preview: [value: number]; commit: [value: number] }>();

const slider = ref<HTMLInputElement>();
const attemptedBeyondLimit = ref(false);
const atLimit = computed(() => props.maximum < props.limit && props.value >= props.maximum);
const rangeStyle = computed(() => {
  const share = (value: number) => ((value - props.minimum) / Math.max(1, props.limit - props.minimum)) * 100;
  return { "--spacing-current": `${share(props.value)}%`, "--spacing-safe": `${share(props.maximum)}%` };
});

function apply(requested: number, commit: boolean): void {
  const allowed = Math.min(props.maximum, Math.max(props.minimum, requested));
  attemptedBeyondLimit.value = requested > props.maximum;
  emit("preview", allowed);
  if (commit) emit("commit", allowed);
}

function readRequested(event: Event, commit: boolean): void {
  apply(Number((event.target as HTMLInputElement).value), commit);
}

defineExpose({ focus: () => slider.value?.focus() });
</script>

<template>
  <div class="resume-layout-slider">
    <div class="resume-line-spacing-heading">
      <strong>{{ label }}</strong>
      <div class="resume-line-spacing-steps">
        <button
          type="button"
          :aria-label="decreaseLabel"
          :title="decreaseLabel"
          :disabled="disabled || value <= minimum"
          @click="apply(value - 1, true)"
        >
          <Minus :size="14" :stroke-width="1.8" aria-hidden="true" />
        </button>
        <span>{{ value }}%</span>
        <button
          type="button"
          :aria-label="increaseLabel"
          :title="increaseLabel"
          :disabled="disabled || value >= maximum"
          @click="apply(value + 1, true)"
        >
          <Plus :size="14" :stroke-width="1.8" aria-hidden="true" />
        </button>
      </div>
    </div>
    <div class="resume-line-spacing-range-wrap">
      <span>{{ lowLabel }}</span>
      <input
        ref="slider"
        type="range"
        :min="minimum"
        :max="limit"
        step="1"
        :value="value"
        :disabled="disabled"
        :aria-label="label"
        :aria-valuetext="`${value}%`"
        :style="rangeStyle"
        @input="readRequested($event, false)"
        @change="readRequested($event, true)"
      />
      <span>{{ highLabel }}</span>
    </div>
    <p
      v-if="atLimit || attemptedBeyondLimit"
      class="resume-line-spacing-warning"
      role="status"
      aria-live="polite"
    >
      {{ $t('继续增大将超过一页，已到达当前安全上限') }}
    </p>
  </div>
</template>
