<script setup lang="ts">
import { ChevronDown, ChevronUp } from "@lucide/vue";

import { QUICK_ACTIONS, useQuickActionsFolded, type QuickAction } from "../chat/quick-actions";

defineProps<{
  /** The Agent is at work and takes no new request. */
  busy?: boolean | undefined;
  /** No model is connected yet: the entries that need one lead to its settings. */
  modelMissing?: boolean | undefined;
}>();
defineEmits<{ run: [action: QuickAction]; connectModel: [] }>();

const folded = useQuickActionsFolded();
</script>

<template>
  <div class="composer-quick-actions" :class="{ folded }" data-testid="composer-quick-actions">
    <div v-if="!folded" class="composer-quick-row" role="group" :aria-label="$t('快捷入口')">
      <button
        v-for="action in QUICK_ACTIONS"
        :key="action.id"
        class="composer-quick-action icon-label"
        :class="{ 'needs-model': modelMissing && action.needsModel }"
        type="button"
        :data-testid="`quick-${action.id}`"
        :disabled="busy && action.needsModel"
        :title="modelMissing && action.needsModel ? $t('需要先连接模型，点击去设置') : undefined"
        @click="modelMissing && action.needsModel ? $emit('connectModel') : $emit('run', action.id)"
      >
        <component :is="action.icon" :size="13" :stroke-width="1.8" aria-hidden="true" />{{ $t(action.label) }}
      </button>
    </div>
    <button
      class="composer-quick-toggle"
      type="button"
      :aria-expanded="!folded"
      :aria-label="folded ? $t('显示快捷入口') : $t('收起快捷入口')"
      :title="folded ? $t('显示快捷入口') : $t('收起快捷入口')"
      @click="folded = !folded"
    >
      <component :is="folded ? ChevronUp : ChevronDown" :size="14" :stroke-width="1.8" aria-hidden="true" />
    </button>
  </div>
</template>
