<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId } from "vue";

import { useAnchoredPopoverPosition } from "../composables/use-anchored-popover-position";
import { isImeComposing } from "../lib/ime-keyboard";

/** A model name to type or to pick: the list narrows while typing, and a name outside it is fine. */
const props = defineProps<{
  models: readonly string[];
  suggested: readonly string[];
  loading: boolean;
  disabled: boolean;
  placeholder: string;
}>();
const model = defineModel<string>({ required: true });
const emit = defineEmits<{ open: [] }>();
const SHOWN = 200;

const field = ref<HTMLInputElement>();
const list = ref<HTMLElement>();
const open = ref(false);
const typed = ref(false);
const active = ref(-1);
const listId = useId();
const { menuStyle } = useAnchoredPopoverPosition(field, open);
/** Without a list there is no menu to see or to close. */
const visible = computed(() => open.value && (props.models.length > 0 || props.loading));
const matches = computed(() => {
  const words = typed.value ? model.value.toLowerCase().split(/\s+/u).filter(Boolean) : [];
  return props.models.filter((id) => words.every((word) => id.toLowerCase().includes(word)));
});
const shown = computed(() => matches.value.slice(0, SHOWN));

const outside = (event: Event): void => {
  const target = event.target as Node;
  if (!field.value?.contains(target) && !list.value?.contains(target)) close();
};
onMounted(() => document.addEventListener?.("pointerdown", outside, true));
onBeforeUnmount(() => document.removeEventListener?.("pointerdown", outside, true));

function show(): void {
  if (props.disabled || open.value) return;
  open.value = true;
  typed.value = false;
  active.value = -1;
  emit("open");
}
function close(): void { open.value = false; }
function changed(): void {
  if (!open.value) show();
  typed.value = true;
  active.value = -1;
}
function pick(id: string): void {
  model.value = id;
  close();
  field.value?.focus();
}
function move(by: number): void {
  if (!shown.value.length) return;
  active.value = (active.value + by + shown.value.length + (active.value < 0 && by < 0 ? 1 : 0)) % shown.value.length;
  void nextTick(() => list.value?.querySelector?.(`[data-index="${active.value}"]`)?.scrollIntoView({ block: "nearest" }));
}
function keydown(event: KeyboardEvent): void {
  if (isImeComposing(event)) return;
  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    event.preventDefault();
    if (open.value) move(event.key === "ArrowDown" ? 1 : -1);
    else show();
  } else if (event.key === "Enter" && open.value && shown.value[active.value]) {
    event.preventDefault();
    pick(shown.value[active.value]!);
  } else if (event.key === "Escape" && visible.value) {
    event.preventDefault();
    event.stopPropagation();
    close();
  } else if (event.key === "Tab") close();
}
</script>

<template>
  <div class="model-picker">
    <input
      ref="field"
      v-model="model"
      type="text"
      name="llm-model"
      role="combobox"
      autocomplete="off"
      spellcheck="false"
      aria-autocomplete="list"
      :aria-expanded="visible"
      :aria-controls="listId"
      :aria-activedescendant="open && active >= 0 ? `${listId}-${active}` : undefined"
      :disabled="disabled"
      :placeholder="placeholder"
      @click="show"
      @input="changed"
      @keydown="keydown"
    >
    <Teleport to="body">
      <div v-if="visible" ref="list" class="dialog-select-menu popover model-picker-menu" :style="menuStyle">
        <p v-if="loading" class="model-picker-note" role="status">{{ $t('正在读取模型列表…') }}</p>
        <p v-else-if="!matches.length" class="model-picker-note">{{ $t('列表里没有这个名字，会按你写的使用。') }}</p>
        <ul v-if="shown.length" :id="listId" role="listbox" :aria-label="$t('模型')">
          <li
            v-for="(id, index) in shown"
            :id="`${listId}-${index}`"
            :key="id"
            role="option"
            :data-index="index"
            :aria-selected="id === model"
          >
            <button
              type="button"
              tabindex="-1"
              class="dialog-select-option"
              :class="{ selected: id === model, focused: index === active }"
              @click="pick(id)"
            >
              <span>{{ id }}</span>
              <small v-if="suggested.includes(id)">{{ $t('推荐') }}</small>
            </button>
          </li>
        </ul>
        <p v-if="matches.length > shown.length" class="model-picker-note">{{ $t('还有更多，输入几个字可以缩小范围。') }}</p>
      </div>
    </Teleport>
  </div>
</template>
