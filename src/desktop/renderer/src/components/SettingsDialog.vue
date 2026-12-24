<script setup lang="ts">
import { ExternalLink, X } from "@lucide/vue";
import { onMounted, ref, watch } from "vue";

import type { DesktopApi } from "@desktop/types";
import { ipcErrorText } from "../app/ipc-error-text";
import { aiReady } from "../settings/ai-ready";
import MailConnectionsSettings from "./MailConnectionsSettings.vue";
import CalendarSettings from "./CalendarSettings.vue";
import AiNativeAutomationSettings from "./AiNativeAutomationSettings.vue";
import AiProviderSettings from "./AiProviderSettings.vue";
import PrivacyDataSection from "./PrivacyDataSection.vue";
import WindowSettings from "./WindowSettings.vue";
import SettingsDialogNav, { type SettingsNavId } from "./SettingsDialogNav.vue";
import { isImeComposing } from "../lib/ime-keyboard";

const props = defineProps<{
  api: DesktopApi;
  conversationId: string;
  section?: SettingsNavId | undefined;
  /** The AI is replying, or the tour is already on screen. */
  tourUnavailable?: boolean;
}>();
const emit = defineEmits<{
  close: [];
  openProfile: [];
  openPreferences: [];
  openAgentTask: [taskId: string];
  restartTour: [];
}>();
const dialog = ref<HTMLElement>();
const activeNav = ref<SettingsNavId>(props.section ?? "profile");
const feedbackError = ref<string>();

const FEEDBACK_URL = "https://github.com/JsChen766/coolto-desktop/issues";

// The page behind can ask for a section while the dialog is open, for example from a chat that failed.
watch(() => props.section, (section) => { if (section) activeNav.value = section; });
// Without a model it is what most people open the settings for.
if (!props.section) void aiReady(props.api).then((ready) => { if (!ready && activeNav.value === "profile") activeNav.value = "ai"; });
onMounted(() => {
  dialog.value?.focus();
  dialog.value?.querySelector<HTMLElement>("[data-settings-initial-focus]")?.focus();
});

function dismiss(event?: Event): void {
  event?.stopPropagation();
  emit("close");
}

function selectNav(id: SettingsNavId): void {
  activeNav.value = id;
}

async function openFeedback(): Promise<void> {
  feedbackError.value = undefined;
  try {
    await props.api.shell.openExternal(FEEDBACK_URL);
  } catch (error: unknown) {
    feedbackError.value = ipcErrorText(error);
  }
}

function keydown(event: KeyboardEvent): void {
  if (isImeComposing(event)) return;
  if (event.key === "Escape") {
    event.preventDefault();
    dismiss();
    return;
  }
  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    const nav = event.target instanceof HTMLElement
      ? event.target.closest("[data-settings-nav]")
      : null;
    if (!nav) return;
    const buttons = [...dialog.value?.querySelectorAll<HTMLButtonElement>("[data-settings-nav]") ?? []];
    const index = buttons.findIndex((button) => button === nav);
    if (index < 0) return;
    const next = event.key === "ArrowDown" ? index + 1 : index - 1;
    if (next < 0 || next >= buttons.length) return;
    const target = buttons[next];
    if (!target) return;
    event.preventDefault();
    target.focus();
    selectNav(target.dataset.settingsNav as SettingsNavId);
    return;
  }
  if (event.key !== "Tab") return;
  if (event.target instanceof HTMLElement &&
      event.target.closest(".privacy-data-dialog")) return;
  if (!dialog.value) return;
  const focusable = [...dialog.value.querySelectorAll<HTMLElement>(
    "button:not(:disabled), input:not(:disabled), [tabindex]:not([tabindex='-1'])",
  )].filter((element) => !element.hidden);
  const first = focusable[0];
  const last = focusable.at(-1);
  if (!first || !last) return;
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}
</script>

<template>
  <div class="dialog-backdrop settings-dialog-backdrop" @mousedown.self="dismiss">
    <section
      ref="dialog"
      class="dialog-card settings-dialog"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-dialog-title"
      data-settings-shell
      tabindex="-1"
      @keydown="keydown"
    >
      <header class="settings-dialog-header">
        <h2 id="settings-dialog-title">{{ $t('设置') }}</h2>
        <button
          class="icon-button"
          type="button"
          :aria-label="$t('关闭设置')"
          :title="$t('关闭设置')"
          @click.stop="dismiss"
        >
          <X :size="17" :stroke-width="1.8" aria-hidden="true" />
        </button>
      </header>

      <div class="settings-dialog-body">
        <SettingsDialogNav :active="activeNav" @select="selectNav" />
        <div class="settings-dialog-pane app-scrollbar" role="region" :aria-label="$t('设置内容')">
          <template v-if="activeNav === 'profile'">
            <h3>{{ $t('个人信息') }}</h3>
            <p class="settings-pane-lead">
              {{ $t('查看和编辑你的联系方式与职业画像，Agent 会使用这些信息生成简历。') }}
            </p>
            <div class="settings-section-actions">
              <button
                class="secondary-button"
                type="button"
                data-settings-initial-focus
                @click="emit('openProfile')"
              >
                {{ $t('编辑个人信息') }}
              </button>
            </div>
            <WindowSettings :api="api" />
          </template>

          <template v-else-if="activeNav === 'ai'">
            <h3>{{ $t('AI 接口') }}</h3>
            <p class="settings-pane-lead">
              {{ $t('选一家模型服务，粘贴它的 API Key。设置只保存在这台电脑，请求直接发给那家服务。') }}
            </p>
            <AiProviderSettings :api="api" @done="dismiss()" />
          </template>

          <template v-else-if="activeNav === 'connections'">
            <h3>{{ $t('连接与日程') }}</h3>
            <p class="settings-pane-lead">
              {{ $t('读取求职邮件的方式，以及系统日历的权限。') }}
            </p>
            <div class="settings-pane-block">
              <MailConnectionsSettings
                :api="api"
                :conversation-id="conversationId"
                @started="emit('openAgentTask', $event)"
              />
              <CalendarSettings :api="api" />
            </div>
          </template>

          <template v-else-if="activeNav === 'automation'">
            <h3>{{ $t('自动化') }}</h3>
            <p class="settings-pane-lead">
              {{ $t('让 Agent 定期复盘投递策略，或监控求职邮件中的截止日期与风险。') }}
            </p>
            <AiNativeAutomationSettings
              :api="api"
              :conversation-id="conversationId"
              @started="emit('openAgentTask', $event)"
            />
          </template>

          <template v-else-if="activeNav === 'privacy'">
            <h3>{{ $t('隐私与数据') }}</h3>
            <p class="settings-pane-lead">
              {{ $t('查看隐私政策、导出或清除本机数据；清除前会再次确认。') }}
            </p>
            <PrivacyDataSection :api="api" />
          </template>

          <template v-else-if="activeNav === 'preferences'">
            <h3>{{ $t('偏好') }}</h3>
            <p class="settings-pane-lead">
              {{ $t('管理长期的表达和求职决策习惯；不会改动个人信息和常用回答。') }}
            </p>
            <button class="secondary-button settings-section-action" type="button" @click="emit('openPreferences')">
              {{ $t('管理偏好') }}
            </button>
          </template>

          <template v-else>
            <h3>{{ $t('帮助与反馈') }}</h3>
            <p class="settings-pane-lead">
              {{ $t('引导用虚构的示例带你走一遍经历、简历和投递，结束后示例会清理，不影响你的数据。') }}
            </p>
            <div class="settings-section-actions">
              <button
                class="secondary-button"
                type="button"
                data-settings-initial-focus
                :disabled="tourUnavailable"
                @click="emit('restartTour')"
              >
                {{ $t('再看一遍引导') }}
              </button>
            </div>
            <p class="settings-pane-lead">
              {{ $t('遇到问题或有功能建议，可以在 GitHub 上告诉我们。页面会在系统浏览器中打开；那里的内容所有人可见，请不要写入个人信息。Coolto 不会自动附带你的简历或聊天内容。') }}
            </p>
            <button class="secondary-button settings-section-action" type="button" @click="openFeedback">
              <ExternalLink :size="14" :stroke-width="1.8" aria-hidden="true" />
              <span>{{ $t('在 GitHub 上反馈') }}</span>
            </button>
            <p v-if="feedbackError" class="form-error" role="alert">{{ feedbackError }}</p>
          </template>
        </div>
      </div>
    </section>
  </div>
</template>
