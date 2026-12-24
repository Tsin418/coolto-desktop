<script setup lang="ts">
import {
  Sparkles,
  Link2,
  MessageSquareText,
  ShieldCheck,
  SlidersHorizontal,
} from "@lucide/vue";
import type { SettingsSection } from "../settings/open-settings";

export type SettingsNavId = SettingsSection;

const props = defineProps<{ active: SettingsNavId }>();
const emit = defineEmits<{ select: [id: SettingsNavId] }>();

const items: { id: SettingsNavId; label: string; icon: typeof Sparkles }[] = [
  { id: "ai", label: "AI 接口", icon: Sparkles },
  { id: "connections", label: "邮箱与日历", icon: Link2 },
  { id: "general", label: "通用", icon: SlidersHorizontal },
  { id: "privacy", label: "隐私与数据", icon: ShieldCheck },
  { id: "help", label: "帮助与反馈", icon: MessageSquareText },
];
</script>

<template>
  <nav class="settings-dialog-nav" :aria-label="$t('设置分类')">
    <ul>
      <li v-for="item in items" :key="item.id">
        <button
          type="button"
          class="settings-dialog-nav-item"
          :class="{ active: props.active === item.id }"
          :aria-current="props.active === item.id ? 'page' : undefined"
          :data-settings-nav="item.id"
          @click="emit('select', item.id)"
        >
          <component :is="item.icon" :size="15" :stroke-width="1.8" aria-hidden="true" />
          <span>{{ $t(item.label) }}</span>
        </button>
      </li>
    </ul>
  </nav>
</template>
