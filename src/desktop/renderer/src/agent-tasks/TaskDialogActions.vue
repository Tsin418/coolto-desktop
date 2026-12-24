<script setup lang="ts">
defineProps<{ stage: "configure" | "review"; busy: boolean }>();
defineEmits<{ cancel: []; back: []; next: []; start: [] }>();
</script>

<template>
  <footer class="dialog-actions loop-dialog-actions">
    <template v-if="stage === 'configure'">
      <button class="secondary-button" type="button" :disabled="busy" @click="$emit('cancel')">{{ $t('取消') }}</button>
      <button class="primary-button" type="button" :disabled="busy" @click="$emit('next')">{{ $t(busy ? '正在处理…' : '下一步') }}</button>
    </template>
    <template v-else>
      <button class="secondary-button" type="button" :disabled="busy" @click="$emit('back')">{{ $t('返回修改') }}</button>
      <button class="primary-button" type="button" :disabled="busy" @click="$emit('start')">{{ $t(busy ? '正在处理…' : '开始') }}</button>
    </template>
  </footer>
</template>
