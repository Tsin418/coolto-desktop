<script setup lang="ts">
import { Check, ChevronDown } from "@lucide/vue";
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  useId,
  watch,
} from "vue";

import { matchingOptions, type DialogSelectOption } from "./dialog-select-types";
import { useAnchoredPopoverPosition } from "../composables/use-anchored-popover-position";
import { isImeComposing } from "../lib/ime-keyboard";

const props = withDefaults(defineProps<{
  modelValue: string;
  options: DialogSelectOption[];
  disabled?: boolean;
  invalid?: boolean;
  describedBy?: string | undefined;
  ariaLabel?: string;
  placeholder?: string;
  /** For long lists: a field above the options to narrow them, with this hint in it. */
  filter?: string | undefined;
}>(), {
  placeholder: "",
});

const emit = defineEmits<{ "update:modelValue": [value: string] }>();

defineOptions({ inheritAttrs: false });

const root = ref<HTMLElement>();
const trigger = ref<HTMLButtonElement>();
const open = ref(false);
const focusedIndex = ref(-1);
/** The arrow keys are in use, so the choice they are on needs a mark of its own. */
const byKey = ref(false);
const listId = useId();

const typed = ref("");
const shown = computed(() => props.filter ? matchingOptions(props.options, typed.value) : props.options);
const filterField = ref<HTMLInputElement>();
const selected = computed(() => props.options.find((option) => option.value === props.modelValue));
const triggerLabel = computed(() => selected.value?.label ?? props.placeholder);

const { menuStyle, syncPosition } = useAnchoredPopoverPosition(trigger, open);

onMounted(() => document.addEventListener("pointerdown", onPointerDown, true));
onBeforeUnmount(() => document.removeEventListener("pointerdown", onPointerDown, true));

watch(() => props.options, () => {
  if (!open.value) return;
  void nextTick(syncPosition);
});
watch(typed, () => { focusedIndex.value = shown.value.findIndex((option) => !option.disabled); }, { flush: "sync" });

function onPointerDown(event: PointerEvent): void {
  if (!open.value || !event.isTrusted) return;
  const target = event.target as Node;
  if (root.value?.contains(target)) return;
  if ((target as Element).closest?.(".dialog-select-menu")) return;
  open.value = false;
}

async function toggle(): Promise<void> {
  if (props.disabled) return;
  open.value = !open.value;
  if (!open.value) {
    focusedIndex.value = -1;
    return;
  }
  typed.value = "";
  const current = shown.value.findIndex((option) => option.value === props.modelValue);
  focusedIndex.value = current >= 0 ? current : shown.value.findIndex((option) => !option.disabled);
  await nextTick();
  syncPosition();
  // Out of sight and as long as all its choices until it has its place: nothing to focus or scroll before.
  await nextTick();
  filterField.value?.focus({ preventScroll: true });
  scrollFocusedIntoView();
}

function close(focusTrigger = true): void {
  open.value = false;
  focusedIndex.value = -1;
  if (focusTrigger) trigger.value?.focus();
}

function pick(value: string): void {
  if (props.modelValue !== value) emit("update:modelValue", value);
  close();
}

function moveFocus(delta: number): void {
  byKey.value = true;
  const total = shown.value.length;
  if (!total) return;
  let index = focusedIndex.value < 0 ? 0 : focusedIndex.value;
  for (let step = 0; step < total; step += 1) {
    index = (index + delta + total) % total;
    if (!shown.value[index]?.disabled) break;
  }
  focusedIndex.value = index;
  scrollFocusedIntoView();
}

function scrollFocusedIntoView(): void {
  document.getElementById(listId)?.querySelector<HTMLElement>(`[data-index="${focusedIndex.value}"]`)
    ?.scrollIntoView({ block: "nearest" });
}

function onTriggerKeydown(event: KeyboardEvent): void {
  if (props.disabled) return;
  // The focus stays on the trigger while the list is open.
  if (open.value) {
    onListKeydown(event);
    return;
  }
  if (event.key === "ArrowDown" || event.key === "ArrowUp" || event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    byKey.value = true;
    void toggle();
  }
}

function onListKeydown(event: KeyboardEvent): void {
  // Typing pinyin uses Enter and the arrows; a space, Home and End belong to the words.
  const typing = Boolean(filterField.value) && event.target === filterField.value;
  if (isImeComposing(event) || typing && [" ", "Home", "End"].includes(event.key)) return;
  if (event.key === "Tab") {
    // From the field in the menu, Tab goes on from where the select stands in the dialog.
    close(typing);
    return;
  }
  if (event.key === "Escape") {
    event.preventDefault();
    event.stopPropagation();
    close();
    return;
  }
  if (event.key === "ArrowDown") {
    event.preventDefault();
    moveFocus(1);
    return;
  }
  if (event.key === "ArrowUp") {
    event.preventDefault();
    moveFocus(-1);
    return;
  }
  if (event.key === "Home") {
    event.preventDefault();
    byKey.value = true;
    focusedIndex.value = shown.value.findIndex((option) => !option.disabled);
    scrollFocusedIntoView();
    return;
  }
  if (event.key === "End") {
    event.preventDefault();
    byKey.value = true;
    for (let index = shown.value.length - 1; index >= 0; index -= 1) {
      if (!shown.value[index]?.disabled) {
        focusedIndex.value = index;
        break;
      }
    }
    scrollFocusedIntoView();
    return;
  }
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    if (focusedIndex.value >= 0) pick(shown.value[focusedIndex.value]!.value);
  }
}
</script>

<template>
  <div ref="root" class="dialog-select">
    <button
      ref="trigger"
      type="button"
      role="combobox"
      class="dialog-select-trigger"
      :class="{ invalid }"
      :disabled="disabled"
      :aria-expanded="open"
      aria-haspopup="listbox"
      :aria-controls="listId"
      :aria-activedescendant="open && focusedIndex >= 0 ? `${listId}-${focusedIndex}` : undefined"
      :aria-invalid="invalid || undefined"
      :aria-describedby="describedBy || undefined"
      :aria-label="ariaLabel"
      v-bind="$attrs"
      @click="toggle"
      @keydown="onTriggerKeydown"
    >
      <span :class="{ 'dialog-select-placeholder': !selected }">{{ triggerLabel }}</span>
      <ChevronDown class="dialog-select-chevron" :size="14" :stroke-width="2" aria-hidden="true" />
    </button>
    <Teleport to="body">
      <ul
        v-if="open"
        :id="listId"
        class="dialog-select-menu popover"
        :class="{ 'by-key': byKey }"
        role="listbox"
        :style="menuStyle"
        :aria-label="ariaLabel"
        tabindex="-1"
        @keydown="onListKeydown"
      >
        <li v-if="filter" class="dialog-select-filter" role="presentation">
          <input ref="filterField" v-model="typed" type="search" :placeholder="filter" :aria-label="filter" :aria-controls="listId"
            :aria-activedescendant="focusedIndex >= 0 ? `${listId}-${focusedIndex}` : undefined">
        </li>
        <li
          v-for="(option, index) in shown"
          :id="`${listId}-${index}`"
          :key="`${option.value}-${index}`"
          role="option"
          :data-index="index"
          :aria-selected="option.value === modelValue"
          :aria-disabled="option.disabled || undefined"
        >
          <button
            type="button"
            tabindex="-1"
            class="dialog-select-option"
            :class="{ selected: option.value === modelValue, focused: index === focusedIndex }"
            :disabled="option.disabled"
            @click="pick(option.value)"
            @mouseenter="focusedIndex = index; byKey = false"
          >
            <Check class="dialog-select-check" :size="14" :stroke-width="2.2" aria-hidden="true" />
            <span>{{ option.label }}</span>
          </button>
        </li>
      </ul>
    </Teleport>
  </div>
</template>
