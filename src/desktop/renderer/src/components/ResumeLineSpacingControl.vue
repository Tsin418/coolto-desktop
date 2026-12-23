<script setup lang="ts">
import { AlignVerticalSpaceAround } from "@lucide/vue";
import {
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
} from "vue";

import {
  RESUME_LINE_SPACING_MAX_PERCENT,
  RESUME_LINE_SPACING_MIN_PERCENT,
} from "../../../../resume/layout-line-spacing";
import { RESUME_TEXT_SIZE_DEFAULT_PERCENT } from "../../../../resume/layout-text-size";
import IconButton from "./IconButton.vue";
import ResumeLayoutSlider from "./ResumeLayoutSlider.vue";

const props = defineProps<{
  value: number;
  maximum: number;
  textValue: number;
  textMaximum: number;
  /** The end of the text size scale, which depends on the template. */
  textLimit: number;
  /** Anything differs from the layout every resume starts with. */
  adjusted?: boolean;
  disabled?: boolean;
  saving?: boolean;
}>();

const emit = defineEmits<{
  preview: [value: number];
  commit: [value: number];
  previewText: [value: number];
  commitText: [value: number];
  fit: [];
  reset: [];
  opened: [];
}>();

const root = ref<HTMLElement>();
const textSlider = ref<InstanceType<typeof ResumeLayoutSlider>>();
const open = ref(false);

onMounted(() => document.addEventListener("pointerdown", closeFromOutside));
onBeforeUnmount(() => document.removeEventListener("pointerdown", closeFromOutside));

// A button that disables itself while the change is saved drops the focus, and with it Escape.
let lastFocused: (HTMLElement & { disabled?: boolean }) | undefined;
watch(() => props.saving, async (saving) => {
  if (saving || !open.value) return;
  await nextTick();
  if (document.activeElement && document.activeElement !== document.body) return;
  if (lastFocused && !lastFocused.disabled) lastFocused.focus();
  else textSlider.value?.focus?.();
});

function rememberFocus(event: FocusEvent): void {
  lastFocused = event.target as HTMLElement;
}

async function toggle(): Promise<void> {
  if (props.disabled) return;
  open.value = !open.value;
  if (!open.value) return;
  emit("opened");
  await nextTick();
  textSlider.value?.focus?.();
}

function closeFromOutside(event: PointerEvent): void {
  if (root.value?.contains(event.target as Node)) return;
  open.value = false;
}

function closeFromKeyboard(): void {
  open.value = false;
  root.value?.querySelector<HTMLButtonElement>("button")?.focus();
}
</script>

<template>
  <div ref="root" class="resume-line-spacing-control" @focusin="rememberFocus" @keydown.esc.stop="closeFromKeyboard">
    <IconButton
      :icon="AlignVerticalSpaceAround"
      :label="$t('调整字号和行间距')"
      :active="open"
      :disabled="disabled"
      @click="toggle"
    />
    <div
      v-if="open"
      class="resume-line-spacing-popover"
      role="dialog"
      :aria-label="$t('调整字号和行间距')"
    >
      <ResumeLayoutSlider
        ref="textSlider"
        :label="$t('字号')"
        :decrease-label="$t('减小字号')"
        :increase-label="$t('增大字号')"
        :low-label="$t('标准')"
        :high-label="$t('较大')"
        :value="textValue"
        :minimum="RESUME_TEXT_SIZE_DEFAULT_PERCENT"
        :limit="textLimit"
        :maximum="textMaximum"
        :disabled="disabled || saving"
        @preview="$emit('previewText', $event)"
        @commit="$emit('commitText', $event)"
      />
      <ResumeLayoutSlider
        :label="$t('行间距')"
        :decrease-label="$t('减小行间距')"
        :increase-label="$t('增大行间距')"
        :low-label="$t('紧凑')"
        :high-label="$t('宽松')"
        :value="value"
        :minimum="RESUME_LINE_SPACING_MIN_PERCENT"
        :limit="RESUME_LINE_SPACING_MAX_PERCENT"
        :maximum="maximum"
        :disabled="disabled || saving"
        @preview="$emit('preview', $event)"
        @commit="$emit('commit', $event)"
      />
      <div class="resume-line-spacing-actions">
        <button type="button" data-testid="resume-fit-page" :disabled="disabled || saving" @click="$emit('fit')">
          {{ $t('适应页面') }}
        </button>
        <button type="button" :disabled="disabled || saving || !adjusted" @click="$emit('reset')">
          {{ $t('还原默认') }}
        </button>
      </div>
      <p v-if="saving" class="resume-line-spacing-saving" role="status">
        {{ $t('正在保存版面…') }}
      </p>
      <p v-else class="resume-line-spacing-note">
        {{ $t('只改变版面。内容是否达标，始终按默认字号和行间距判断。') }}
      </p>
    </div>
  </div>
</template>
