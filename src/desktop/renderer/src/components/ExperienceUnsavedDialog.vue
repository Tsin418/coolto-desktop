<script setup lang="ts">
import { useEscapeLayer } from "../composables/use-escape-layer";
import type { LeaveChoice, LeaveReason } from "../experiences/use-unsaved-experience";

defineProps<{ reason: LeaveReason }>();
const emit = defineEmits<{ answer: [choice: LeaveChoice] }>();
useEscapeLayer(() => true, () => emit("answer", "stay"), { dialog: true });
</script>

<template>
  <!-- Quitting can ask while another dialog of the app is open, so this one goes on top. -->
  <Teleport to="body">
    <div class="dialog-backdrop">
      <section
        class="dialog-card experience-unsaved-dialog"
        role="dialog"
        aria-modal="true"
        :aria-label="$t('这条经历还有未保存的修改')"
      >
        <h2>{{ $t('这条经历还有未保存的修改') }}</h2>
        <p>
          {{ reason === 'quit'
            ? $t('Coolto 因此还没有退出。不保存就退出，这些修改会丢失。')
            : $t('不保存就离开，这些修改会丢失。') }}
        </p>
        <div class="dialog-actions">
          <button class="secondary-button" type="button" @click="$emit('answer', 'stay')">
            {{ $t('继续编辑') }}
          </button>
          <button class="secondary-button danger-text" type="button" @click="$emit('answer', 'discard')">
            {{ reason === 'quit' ? $t('不保存并退出') : $t('不保存') }}
          </button>
          <button class="primary-button" type="button" @click="$emit('answer', 'save')">
            {{ reason === 'quit' ? $t('保存并退出') : $t('保存') }}
          </button>
        </div>
      </section>
    </div>
  </Teleport>
</template>
