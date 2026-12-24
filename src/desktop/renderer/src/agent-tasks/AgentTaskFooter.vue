<script setup lang="ts">
import { LoaderCircle, Square, Trash2 } from "@lucide/vue";
import { nextTick, shallowRef, useTemplateRef, watch } from "vue";

const props = defineProps<{
  taskId: string; canStop: boolean; busy: string | undefined;
}>();
const emit = defineEmits<{ stop: []; delete: [] }>();
const asking = shallowRef(false);
const confirmButton = useTemplateRef<HTMLButtonElement>("confirmButton");
const deleteButton = useTemplateRef<HTMLButtonElement>("deleteButton");
watch(() => props.taskId, () => { asking.value = false; });

async function ask(): Promise<void> {
  asking.value = true;
  await nextTick();
  confirmButton.value?.focus();
}
async function dismiss(): Promise<void> {
  asking.value = false;
  await nextTick();
  deleteButton.value?.focus();
}
</script>

<template>
  <footer class="danger-actions">
    <div v-if="asking" class="delete-confirm" @keydown.esc.stop="dismiss">
      <span>{{ $t(canStop
        ? '删除会先停止任务，再移除它的记录、找到的岗位和结果。你的投递和已存的岗位会保留。'
        : '会移除它的记录、找到的岗位和结果。你的投递和已存的岗位会保留。') }}</span>
      <button ref="confirmButton" type="button" class="delete-now" :disabled="Boolean(busy)" @click="emit('delete')">{{ $t('确认删除') }}</button>
      <button type="button" class="plain" :disabled="Boolean(busy)" @click="dismiss">{{ $t('取消') }}</button>
    </div>
    <template v-else>
      <button v-if="canStop" type="button" :disabled="Boolean(busy)" @click="emit('stop')">
        <Square :size="14" aria-hidden="true" />{{ $t('停止任务') }}
      </button>
      <button ref="deleteButton" type="button" :disabled="Boolean(busy)" @click="ask">
        <Trash2 :size="14" aria-hidden="true" />{{ $t('删除任务') }}
      </button>
    </template>
    <span v-if="busy" class="working" role="status"><LoaderCircle class="spin" :size="14" aria-hidden="true" />{{ $t('正在处理…') }}</span>
  </footer>
</template>

<style scoped>
.danger-actions, .delete-confirm { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.danger-actions { margin-top: 22px; padding-top: 16px; border-top: 1px solid var(--border); color: var(--muted); }
.danger-actions button { display: inline-flex; gap: 7px; align-items: center; padding: 8px 11px; border: 1px solid var(--border);
  border-radius: 8px; background: transparent; color: var(--danger); font: inherit; cursor: pointer; }
.danger-actions button:disabled { cursor: default; opacity: .7; }
.danger-actions .plain { color: var(--text); }
.danger-actions .delete-now { border-color: transparent; background: var(--danger); color: var(--bg); }
.delete-confirm span { flex: 1 1 260px; font-size: 13px; }
.working { display: inline-flex; gap: 6px; align-items: center; font-size: 13px; }
</style>
