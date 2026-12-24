<script setup lang="ts">
import {
  CircleAlert,
  CircleCheck,
  CirclePause,
  MessageCircleQuestion,
  Square,
} from "@lucide/vue";
import type { ConversationRunTerminal } from "@desktop/types";
import ModelErrorActions from "./ModelErrorActions.vue";
import { connectModel } from "../settings/open-settings";
import { pointsAtAiSettings } from "../settings/ai-provider-messages";
import { openProfileDialog } from "../profile/open-profile-dialog";
import { PROFILE_FORM_FIELDS } from "../profile/profile-form";
import { translateSentences } from "../i18n/host-sentences";
import { localeCode, translate, translateFormat } from "../i18n/locale";

const props = defineProps<{ terminal: ConversationRunTerminal }>();
const emit = defineEmits<{
  continue: [];
  restart: [];
  regenerate: [];
  openDraft: [artifactId: string];
  newChat: [];
}>();

function goOn(): void {
  const { canContinue, status } = props.terminal;
  if (canContinue && status !== "needs_user_decision") emit("continue");
  else if (status === "failed" || status === "cancelled") emit("restart");
}

/** The task goes on by itself once a model is connected. */
function connect(): void {
  connectModel(goOn);
}

function title(): string {
  if (props.terminal.status === "ready_for_approval") return "简历已就绪";
  if (props.terminal.status === "usable") return "简历可以使用";
  // Also what a paused task leaves in its chat, so not "cancelled".
  if (props.terminal.status === "cancelled") return "本次运行已停止";
  if (props.terminal.status === "stopped") return "已停止追问";
  if (props.terminal.regenerate) return "资料有变化";
  if (props.terminal.status === "needs_user_decision") return "等待你补充信息";
  return "任务未完成";
}

function message(): string {
  const { message: text, missingContact, regenerate } = props.terminal;
  if (regenerate) return translateSentences(text ?? "");
  // The title needs no second line that says it again; chats of earlier versions hold "任务已取消。".
  if (!missingContact) return text === `${title()}。` || text === "任务已取消。" ? "" : translate(text ?? "最近一次任务未完成。");
  const names = PROFILE_FORM_FIELDS.filter((field) => missingContact.includes(field.key))
    .map((field) => translate(field.label));
  return translateFormat("生成简历还缺少个人信息：{fields}。填好后点“继续完成”。", {
    fields: names.join(localeCode() === "zh-CN" ? "、" : ", "),
  });
}
</script>

<template>
  <aside class="chat-run-terminal" :class="`is-${terminal.status}`" role="status">
    <CircleCheck
      v-if="terminal.status === 'ready_for_approval' || terminal.status === 'usable'"
      :size="17"
      aria-hidden="true"
    />
    <CirclePause v-else-if="terminal.status === 'cancelled'" :size="17" aria-hidden="true" />
    <Square v-else-if="terminal.status === 'stopped'" :size="17" aria-hidden="true" />
    <MessageCircleQuestion
      v-else-if="terminal.status === 'needs_user_decision'"
      :size="17"
      aria-hidden="true"
    />
    <CircleAlert v-else aria-hidden="true" :size="17" />
    <div>
      <strong>{{ $t(title()) }}</strong>
      <span v-if="message()">{{ message() }}</span>
      <div class="chat-run-terminal-actions">
        <button
          v-if="terminal.missingContact"
          class="secondary-button"
          type="button"
          @click="openProfileDialog({ field: terminal.missingContact[0] })"
        >
          {{ $t('填写个人信息') }}
        </button>
        <button
          v-if="terminal.regenerate"
          class="secondary-button"
          type="button"
          @click="$emit('regenerate')"
        >
          {{ $t('用最新资料重新生成') }}
        </button>
        <button
          v-if="pointsAtAiSettings(terminal.message)"
          class="secondary-button"
          type="button"
          @click="connect"
        >
          {{ $t('打开 AI 设置') }}
        </button>
        <button
          v-if="terminal.artifactId"
          class="secondary-button"
          type="button"
          @click="$emit('openDraft', terminal.artifactId)"
        >
          {{ $t('打开已保留草稿') }}
        </button>
        <button
          v-if="terminal.canContinue && (terminal.status !== 'needs_user_decision' || terminal.missingContact)"
          class="secondary-button"
          type="button"
          @click="$emit('continue')"
        >
          {{ $t('继续完成') }}
        </button>
        <button
          v-if="terminal.status === 'failed' || terminal.status === 'cancelled'"
          class="secondary-button"
          type="button"
          @click="$emit('restart')"
        >
          {{ $t('重新开始') }}
        </button>
        <ModelErrorActions v-if="terminal.status === 'failed'" :message="terminal.message" can-go-on @go-on="goOn" @new-chat="$emit('newChat')" />
      </div>
    </div>
  </aside>
</template>
