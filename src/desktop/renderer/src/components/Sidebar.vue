<script setup lang="ts">
import { Ellipsis } from "@lucide/vue";
import { onBeforeUnmount, onMounted, ref } from "vue";

import type {
  AppUpdateState,
  ConversationSummary,
} from "@desktop/types";
import type { ResumeDraftSummary } from "../../../../resume/draft/types";
import { conversationTitle } from "../chat/conversation-list";
import { useConversationSearch } from "../chat/use-conversation-search";
import { useEscapeLayer } from "../composables/use-escape-layer";
import { relativeTime } from "../lib/relative-time";
import type { ResumeChange } from "../job-assets/use-resume-maintenance";
import SidebarConversationSearch from "./SidebarConversationSearch.vue";
import SidebarPrimaryNavigation from "./SidebarPrimaryNavigation.vue";
import SidebarResumeList from "./SidebarResumeList.vue";
import UserAccountMenu from "./UserAccountMenu.vue";

const props = defineProps<{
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
const search = useConversationSearch(() => props.conversations);
const { answered, failed, listed, query } = search;
const searchField = ref<InstanceType<typeof SidebarConversationSearch>>();
const list = ref<HTMLElement>();

function openFirst(): void {
  const first = answered.value ? listed.value[0] : undefined;
  if (first && !props.generating) emit("select", first.conversation.id);
}

/** Up and down walk through the rows; above the first one is the search field. */
function moveInList(event: KeyboardEvent | undefined, step: 1 | -1): void {
  const rows = [...list.value?.querySelectorAll<HTMLElement>(".conversation-row") ?? []];
  const from = event ? rows.indexOf(event.target as HTMLElement) : -1;
  if (event && from < 0) return;
  event?.preventDefault();
  if (from + step < 0) searchField.value?.focus();
  else rows[from + step]?.focus();
}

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
      <SidebarConversationSearch
        ref="searchField"
        v-model="query"
        @open-first="openFirst"
        @enter-list="moveInList(undefined, 1)"
      />
      <div
        ref="list"
        class="conversation-scroll"
        @keydown.down="moveInList($event, 1)"
        @keydown.up="moveInList($event, -1)"
      >
        <p v-if="conversations.length === 0" class="sidebar-empty">
          {{ $t('暂无对话') }}
        </p>
        <p v-else-if="listed.length === 0" class="sidebar-empty conversation-search-empty" role="status">
          {{ failed ? $t('搜索没有完成，请再试一次') : $tf('没有找到包含“{query}”的对话', { query: query.trim() }) }}
        </p>
        <div
          v-for="{ conversation, snippet } in listed"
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
          <span class="conversation-title">{{ conversationTitle(conversation.title) }}<small
            v-if="snippet" class="conversation-snippet" :title="snippet">{{ snippet }}</small></span>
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
