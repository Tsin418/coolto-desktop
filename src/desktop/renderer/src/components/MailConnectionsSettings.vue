<script setup lang="ts">
import { CalendarClock, Mail } from "@lucide/vue";
import { ref } from "vue";

import type { DesktopApi } from "@desktop/types";
import MailScheduleLoopDialog from "../agent-tasks/MailScheduleLoopDialog.vue";
import MailProviderRow from "../mail/MailProviderRow.vue";
import { useMailConnections } from "../mail/use-mail-connections";

const props = defineProps<{ api: DesktopApi; conversationId: string }>();
const emit = defineEmits<{ started: [taskId: string] }>();
const mail = useMailConnections(props.api);
const { providers, connections, busy, errors, notices } = mail;
const scheduleOpen = ref(false);
</script>

<template>
  <section class="settings-section">
    <div class="settings-section-title icon-label">
      <Mail :size="15" :stroke-width="1.8" aria-hidden="true" />
      <h3>{{ $t('求职邮件') }}</h3>
    </div>
    <p class="settings-section-desc">
      {{ $t('把面试邀请和申请结果写进投递追踪，有三种方式。Coolto 只读取邮件，不会发送、删除或修改；每次写入前都先请你确认。') }}
    </p>
    <div class="mail-way">
      <h4>{{ $t('粘贴或拖入一封邮件') }}</h4>
      <p class="settings-section-desc">{{ $t('不需要设置。在投递追踪里点“从邮件更新”，或把邮件正文、.eml 文件放进对话输入框。') }}</p>
    </div>
    <div class="mail-way">
      <h4>{{ $t('读取内置浏览器里打开的邮件') }}</h4>
      <p class="settings-section-desc">{{ $t('不需要设置。在内置浏览器里自己登录 Outlook.com、163 或 QQ 邮箱，打开一封邮件，再让 Agent 检查。它只读当前打开的那一封，不会自己翻看收件箱。Google 通常不允许在内置浏览器里登录 Gmail。') }}</p>
    </div>
    <div class="mail-way">
      <h4>{{ $t('直接连接 Gmail 或 Outlook') }}</h4>
      <p class="settings-section-desc">{{ $t('需要先在 Google 或 Microsoft 创建你自己的客户端 ID，之后检查新邮件不用打开网页。只申请读取收件箱的权限。') }}</p>
      <MailProviderRow v-for="provider in providers" :key="provider.provider" :api="api" :provider="provider"
        :connection="connections.find((item) => item.provider === provider.provider)"
        :busy="busy?.provider === provider.provider ? busy.action : undefined" :locked="Boolean(busy)"
        :error="errors[provider.provider]" :notice="notices[provider.provider]"
        @connect="mail.connect(provider.provider)" @cancel="mail.cancelConnect()"
        @disconnect="mail.disconnect(connections.find((item) => item.provider === provider.provider)!)"
        @changed="mail.load()" />
      <p v-if="errors.list" class="form-error" role="alert">{{ errors.list }}</p>
    </div>
    <div class="settings-section-actions">
      <button class="secondary-button" type="button" @click="scheduleOpen = true">
        <CalendarClock :size="14" aria-hidden="true" />{{ $t('定期检查收件箱') }}
      </button>
    </div>
    <p class="settings-section-desc">{{ $t('已连接的邮箱会按间隔检查新邮件。只在 Coolto 打开时进行。') }}</p>
    <MailScheduleLoopDialog v-if="scheduleOpen" :api="api"
      :conversation-id="conversationId" :connections="connections"
      @close="scheduleOpen = false" @started="scheduleOpen = false; emit('started', $event)" />
  </section>
</template>

<style scoped>
.mail-way { display: grid; gap: 3px; margin-top: 6px; }
.mail-way h4 { margin: 0; font-size: 12.5px; font-weight: 600; }
.mail-provider:first-of-type { margin-top: 6px; }
</style>
