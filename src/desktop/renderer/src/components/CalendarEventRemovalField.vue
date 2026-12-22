<script setup lang="ts">
/** What a delete does to calendar events: shown wherever an interview is deleted. */
defineProps<{ events: number }>();
const remove = defineModel<boolean>({ required: true });
</script>

<template>
  <template v-if="events">
    <label class="tracker-check-field">
      <input type="checkbox" :checked="remove"
        @change="remove = ($event.target as HTMLInputElement).checked" />
      <span>{{ $tf('同时删除系统日历里的事件（{count} 个）', { count: events }) }}</span>
    </label>
    <p class="tracker-child-hint">{{ $t('删除日历事件需要“完整访问”权限，系统可能会询问一次。') }}</p>
  </template>
  <p v-else class="tracker-child-hint">{{ $t('用日历文件添加过的面试，需要在日历应用里手动删除。') }}</p>
</template>
