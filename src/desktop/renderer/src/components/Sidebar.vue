<script setup lang="ts">
import { Ellipsis } from "@lucide/vue";
import { onBeforeUnmount, onMounted, ref } from "vue";

import type {
  AppUpdateState,
  ConversationSummary,
} from "@desktop/types";
import type { ResumeDraftSummary } from "../../../../resume/draft/types";
import { conversationTitle } from "../chat/conversation-list";
import { useEscapeLayer } from "../composables/use-escape-layer";
import { relativeTime } from "../lib/relative-time";
import type { ResumeChange } from "../job-assets/use-resume-maintenance";
import SidebarPrimaryNavigation from "./SidebarPrimaryNavigation.vue";
import SidebarResumeList from "./SidebarResumeList.vue";
import UserAccountMenu from "./UserAccountMenu.vue";

defineProps<{
  conversations: ConversationSummary[];
  currentId: string | undefined;
  dark: boolean;
  resumeDrafts: ResumeDraftSummary[];
  currentDraftId: string | undefined;
  activeView: "chat" | "agent_tasks" | "experiences" | "library" | "tracker" | "material";
  generating: boolean;
  updateState: AppUpdateState;
}>();

const emit = defineEmits<{
  create: [];
  openExperiences: [];
  openAgentTasks: [];
  openMaterial: [];
  select: [conversationId: string];
  selectDraft: [artifactId: string];
  resumesChanged: [change: ResumeChange];
  openLibrary: [];
  openTracker: [];
  rename: [conversation: ConversationSummary];
  delete: [conversation: ConversationSummary];
  toggleTheme: [];
  openProfile: [trigger: HTMLElement];
  openSettings: [];
  checkUpdate: [];
  downloadUpdate: [];
  installUpdate: [];
  logout: [];
}>();

const openMenuId = ref<string>();

function toggleConversationMenu(
  event: MouseEvent,
  conversationId: string,
): void {
  event.stopPropagation();
  openMenuId.value =
    openMenuId.value === conversationId ? undefined : conversationId;
}

function closeMenus(): void {
  openMenuId.value = undefined;
}

function runConversationAction(
  action: "rename" | "delete",
  conversation: ConversationSummary,
): void {
  closeMenus();
  if (action === "rename") {
    emit("rename", conversation);
  } else {
    emit("delete", conversation);
  }
}

// The account menu closes itself.
useEscapeLayer(() => Boolean(openMenuId.value) && openMenuId.value !== "user", closeMenus);
onMounted(() => window.addEventListener("click", closeMenus));
onBeforeUnmount(() => window.removeEventListener("click", closeMenus));
</script>

<template>
  <aside class="sidebar">
    <header class="sidebar-header window-drag">
      <div class="brand-row">
        <span>Coolto</span>
      </div>
    </header>

    <SidebarPrimaryNavigation
      :active-view="activeView"
      :generating="generating"
      @create="$emit('create')"
      @open-experiences="$emit('openExperiences')"
      @open-agent-tasks="$emit('openAgentTasks')"
      @open-library="$emit('openLibrary')"
      @open-material="$emit('openMaterial')"
      @open-tracker="$emit('openTracker')"
    />

    <SidebarResumeList
      :drafts="resumeDrafts"
      :current-id="currentDraftId"
      :generating="generating"
      :open-menu-id="openMenuId"
      @select="$emit('selectDraft', $event)"
      @menu="openMenuId = $event"
      @changed="$emit('resumesChanged', $event)"
    />

    <section class="sidebar-section conversation-section">
      <p class="section-label">{{ $t('对话历史') }}</p>
      <div class="conversation-scroll">
        <p v-if="conversations.length === 0" class="sidebar-empty">
          {{ $t('暂无对话') }}
        </p>
        <div
          v-for="conversation in conversations"
          :key="conversation.id"
          class="conversation-row"
          :class="{ active: conversation.id === currentId, disabled: generating }"
          role="button"
          tabindex="0"
          :aria-disabled="generating"
          :title="generating ? $t('正在生成中，完成或停止后再切换') : undefined"
          @click="!generating && $emit('select', conversation.id)"
          @keydown.enter.self="!generating && $emit('select', conversation.id)"
          @keydown.space.self.prevent="!generating && $emit('select', conversation.id)"
        >
          <span class="conversation-title">{{ conversationTitle(conversation.title) }}</span>
          <span class="conversation-slot">
            <span class="conversation-time">
              {{ relativeTime(conversation.updatedAt) }}
            </span>
            <button
              class="conversation-more"
              type="button"
              :aria-label="$t('对话选项')"
              :title="$t('对话选项')"
              :aria-expanded="openMenuId === conversation.id"
              @click="toggleConversationMenu($event, conversation.id)"
            >
              <Ellipsis :size="15" :stroke-width="1.9" aria-hidden="true" />
            </button>
            <div
              v-if="openMenuId === conversation.id"
              class="popover conversation-menu"
              @click.stop
            >
              <button
                type="button"
                @click="runConversationAction('rename', conversation)"
              >
                {{ $t('重命名') }}
              </button>
              <button
                class="danger-text"
                type="button"
                @click="runConversationAction('delete', conversation)"
              >
                {{ $t('删除') }}
              </button>
            </div>
          </span>
        </div>
      </div>
    </section>

    <div class="sidebar-footer">
      <UserAccountMenu
        :dark="dark"
        :open="openMenuId === 'user'"
        :update-state="updateState"
        @toggle="openMenuId = openMenuId === 'user' ? undefined : 'user'"
        @close="openMenuId = undefined"
        @toggle-theme="$emit('toggleTheme')"
        @open-profile="$emit('openProfile', $event)"
        @open-settings="$emit('openSettings')"
        @check-update="$emit('checkUpdate')"
        @download-update="$emit('downloadUpdate')"
        @install-update="$emit('installUpdate')"
      />
    </div>
  </aside>
</template>
