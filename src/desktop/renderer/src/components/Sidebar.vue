<script setup lang="ts">
import { Ellipsis } from "@lucide/vue";
import { onBeforeUnmount, onMounted, ref } from "vue";

import type {
  AppUpdateState,
  ConversationSummary,
} from "@desktop/types";
import type { AppView } from "../app/use-pages";
import { conversationTitle } from "../chat/conversation-list";
import { useConversationSearch } from "../chat/use-conversation-search";
import { useEscapeLayer } from "../composables/use-escape-layer";
import { relativeTime } from "../lib/relative-time";
import { vRoving } from "../lib/roving-list";
import SidebarConversationSearch from "./SidebarConversationSearch.vue";
import SidebarPrimaryNavigation, { type PrimaryView } from "./SidebarPrimaryNavigation.vue";
import SidebarTaskStatus from "./SidebarTaskStatus.vue";
import UserAccountMenu from "./UserAccountMenu.vue";

const props = defineProps<{
  conversations: ConversationSummary[];
  currentId: string | undefined;
  dark: boolean;
  activeView: AppView;
  /** An answer is being written: no other chat opens meanwhile, every other page does. */
  generating: boolean;
  /** A card in the open chat waits for the user, also after a restart. */
  awaitingUser?: boolean;
  /** The first page or the tour owns the window; `lockedReason` says which and what opens it. */
  locked?: boolean;
  lockedReason?: string | undefined;
  updateState: AppUpdateState;
}>();

const emit = defineEmits<{
  create: [];
  open: [view: PrimaryView];
  openTask: [taskId: string];
  select: [conversationId: string];
  rename: [conversation: ConversationSummary];
  delete: [conversation: ConversationSummary];
  toggleTheme: [];
  openProfile: [];
  openSettings: [];
  checkUpdate: [];
  downloadUpdate: [];
  installUpdate: [];
}>();

const openMenuId = ref<string>();
const search = useConversationSearch(() => props.conversations);
const { answered, failed, listed, query } = search;
const searchField = ref<InstanceType<typeof SidebarConversationSearch>>();
const list = ref<HTMLElement>();

function openFirst(): void {
  const first = answered.value ? listed.value[0] : undefined;
  if (first) select(first.conversation.id);
}

/** Another chat than the one being answered is asked for as well: the shell tells what to wait for. */
function select(conversationId: string): void {
  if (!props.locked) emit("select", conversationId);
}

/** The chat being answered can always be opened again. */
function blocked(conversationId: string): boolean {
  return Boolean(props.locked) || (props.generating && conversationId !== props.currentId);
}

function answering(conversationId: string): boolean {
  return props.generating && conversationId === props.currentId;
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
  <aside class="sidebar" :aria-label="$t('侧栏')">
    <header class="sidebar-header window-drag">
      <div class="brand-row">
        <span>Coolto</span>
      </div>
    </header>

    <SidebarPrimaryNavigation
      :active-view="activeView"
      :generating="generating"
      :locked="locked ?? false"
      :locked-reason="lockedReason"
      @create="$emit('create')"
      @open="$emit('open', $event)"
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
        v-roving="'.conversation-item'"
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
        <div v-for="{ conversation, snippet } in listed" :key="conversation.id" class="conversation-item">
          <div
            class="conversation-row"
            :class="{ active: conversation.id === currentId && activeView === 'chat', disabled: blocked(conversation.id) }"
            role="button"
            tabindex="0"
            :aria-disabled="blocked(conversation.id)"
            :aria-current="conversation.id === currentId && activeView === 'chat' ? 'true' : undefined"
            :aria-describedby="locked ? 'sidebar-locked-reason' : undefined"
            :title="locked && lockedReason ? $t(lockedReason)
              : generating && blocked(conversation.id) ? $t('上一个回答还没写完，等它完成或停止后再换对话') : undefined"
            @click="select(conversation.id)"
            @keydown.enter.self="select(conversation.id)"
            @keydown.space.self.prevent="select(conversation.id)"
          >
            <span class="conversation-title">{{ conversationTitle(conversation.title) }}<small
              v-if="snippet" class="conversation-snippet" :title="snippet">{{ snippet }}</small></span>
            <span v-if="(generating || awaitingUser) && conversation.id === currentId" class="conversation-time conversation-running">{{
              awaitingUser ? $t('等你确认') : $t('正在回答') }}</span>
            <span v-else class="conversation-time">{{ relativeTime(conversation.updatedAt) }}</span>
          </div>
          <button
            class="conversation-more"
            type="button"
            :aria-label="$tf('“{title}”的更多操作', { title: conversationTitle(conversation.title) })"
            :title="$t('对话选项')"
            :aria-expanded="openMenuId === conversation.id"
            @click="toggleConversationMenu($event, conversation.id)"
          >
            <Ellipsis :size="15" :stroke-width="1.9" aria-hidden="true" />
          </button>
          <div v-if="openMenuId === conversation.id" class="popover conversation-menu" @click.stop>
            <button type="button" @click="runConversationAction('rename', conversation)">{{ $t('重命名') }}</button>
            <button class="danger-text" type="button" :disabled="answering(conversation.id)"
              :title="answering(conversation.id) ? $t('正在回答，完成或停止后再删除') : undefined"
              @click="runConversationAction('delete', conversation)">
              {{ $t('删除') }}
            </button>
          </div>
        </div>
      </div>
    </section>

    <div class="sidebar-footer">
      <SidebarTaskStatus v-if="!locked" :active="activeView === 'agent_tasks'" @open="$emit('openTask', $event)" />
      <UserAccountMenu
        :dark="dark"
        :open="openMenuId === 'user'"
        :locked="locked ?? false"
        :locked-reason="lockedReason"
        :update-state="updateState"
        @toggle="openMenuId = openMenuId === 'user' ? undefined : 'user'"
        @close="openMenuId = undefined"
        @toggle-theme="$emit('toggleTheme')"
        @open-profile="$emit('openProfile')"
        @open-settings="$emit('openSettings')"
        @check-update="$emit('checkUpdate')"
        @download-update="$emit('downloadUpdate')"
        @install-update="$emit('installUpdate')"
      />
    </div>
  </aside>
</template>
