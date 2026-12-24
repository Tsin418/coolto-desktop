<script setup lang="ts">
import { BriefcaseBusiness, CalendarCheck, FolderOpen, SearchCheck, SquarePen } from "@lucide/vue";

import type { AppView } from "../app/use-pages";

export type PrimaryView = Extract<AppView, "today" | "find_jobs" | "tracker" | "materials">;

defineProps<{
  activeView: AppView;
  /** Another chat has to wait for the answer being written; every other page stays open. */
  generating: boolean;
  /** The first page or the tour owns the window. */
  locked?: boolean;
  /** Why, as a sentence; shown under the buttons it is about. */
  lockedReason?: string | undefined;
}>();
defineEmits<{ create: []; open: [view: PrimaryView] }>();

const pages: Array<{ view: PrimaryView; label: string; icon: typeof FolderOpen }> = [
  { view: "today", label: "今天", icon: CalendarCheck },
  { view: "find_jobs", label: "找岗位", icon: SearchCheck },
  { view: "tracker", label: "投递与面试", icon: BriefcaseBusiness },
  { view: "materials", label: "我的资料", icon: FolderOpen },
];
</script>

<template>
  <nav class="sidebar-primary-navigation" :aria-label="$t('主要功能')">
    <button
      class="new-chat-button icon-label"
      data-testid="sidebar-new-chat"
      type="button"
      :disabled="locked"
      :aria-disabled="generating || undefined"
      :aria-describedby="locked ? 'sidebar-locked-reason' : undefined"
      :title="locked && lockedReason ? $t(lockedReason) : generating ? $t('上一个回答还没写完，等它完成或停止后再换对话') : undefined"
      @click="$emit('create')"
    >
      <SquarePen :size="16" :stroke-width="1.8" aria-hidden="true" />
      <span>{{ $t('新对话') }}</span>
    </button>
    <button
      v-for="page in pages"
      :key="page.view"
      class="new-chat-button icon-label"
      :class="{ active: activeView === page.view }"
      :aria-current="activeView === page.view ? 'page' : undefined"
      :data-nav="page.view"
      type="button"
      :disabled="locked"
      :aria-describedby="locked ? 'sidebar-locked-reason' : undefined"
      :title="locked && lockedReason ? $t(lockedReason) : undefined"
      @click="$emit('open', page.view)"
    >
      <component :is="page.icon" :size="16" :stroke-width="1.8" aria-hidden="true" />
      <span>{{ $t(page.label) }}</span>
    </button>
    <p v-if="locked && lockedReason" id="sidebar-locked-reason" class="sidebar-locked-reason">{{ $t(lockedReason) }}</p>
  </nav>
</template>
