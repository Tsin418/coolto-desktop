<script setup lang="ts">
import { useEscapeLayer } from "../composables/use-escape-layer";

defineProps<{ title: string }>();
const emit = defineEmits<{ close: []; confirm: [] }>();
useEscapeLayer(() => true, () => emit("close"), { dialog: true });
</script>

<template>
  <div class="dialog-backdrop" @mousedown.self="$emit('close')">
    <section
      class="dialog-card"
      role="dialog"
      aria-modal="true"
      :aria-label="$t('创建本地简历工作副本')"
    >
      <h2>{{ $t('创建本地工作副本？') }}</h2>
      <p>
        {{ $tf('“{title}”是简历库中已保存的只读版本。确认后，Coolto 会基于它关联的真实 JD 与来源经历重建可编辑的工作副本；不会覆盖已保存的简历。缺少必要来源时会继续向你确认。', { title }) }}
      </p>
      <div class="dialog-actions">
        <button class="secondary-button" type="button" @click="$emit('close')">
          {{ $t('取消') }}
        </button>
        <button class="primary-button" type="button" @click="$emit('confirm')">
          {{ $t('确认创建') }}
        </button>
      </div>
    </section>
  </div>
</template>
