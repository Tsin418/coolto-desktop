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
      :aria-label="$t('创建可以修改的草稿？')"
    >
      <h2>{{ $t('创建可以修改的草稿？') }}</h2>
      <p>
        {{ $tf('“{title}”是已保存的简历，不能直接改。确认后，Coolto 会用它关联的岗位和经历写一份可以修改的草稿，已保存的那份不变。缺少岗位或经历时会先问你。', { title }) }}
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
