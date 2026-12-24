<script setup lang="ts">
import { CalendarClock, Mail } from "@lucide/vue";
import { computed, ref, watch } from "vue";

import type { DesktopApi } from "@desktop/types";
import MailScheduleLoopDialog from "../agent-tasks/MailScheduleLoopDialog.vue";
import MailboxSettings from "../mail/MailboxSettings.vue";
import MailProviderRow from "../mail/MailProviderRow.vue";
import { useMailConnections } from "../mail/use-mail-connections";

const props = defineProps<{ api: DesktopApi }>();
const emit = defineEmits<{ started: [taskId: string] }>();
const mail = useMailConnections(props.api);
const { providers, connections, busy, errors, notices } = mail;
const scheduleOpen = ref(false);
/** Opens for a mailbox that is connected, and stays open to tell how disconnecting went. */
const advanced = ref(false);
watch(connections, (items) => { if (items.length > 0) advanced.value = true; });
const lost = computed(() => providers.value.some((provider) => provider.lost));
watch(lost, (value) => { if (value) advanced.value = true; });
</script>

<template>
  <section class="settings-section">
    <div class="settings-section-title icon-label">
      <Mail :size="15" :stroke-width="1.8" aria-hidden="true" />
      <h3>{{ $t('求职邮件') }}</h3>
    </div>
    <p class="settings-section-desc">
      {{ $t('把面试邀请、笔试和申请结果写进「投递与面试」。每次写入前都先请你确认。') }}
    </p>
    <MailboxSettings :api="api" />
    <div class="mail-way">
      <h4>{{ $t('粘贴通知，或拖入邮件文件') }}</h4>
      <p class="settings-section-desc">{{ $t('不需要设置。在「投递与面试」里点“粘贴通知”，邮件、短信、微信消息都可以；也可以把内容或 .eml 文件放进对话输入框。') }}</p>
    </div>
    <details class="mail-advanced" :open="advanced">
      <summary>{{ $t('高级：让助手读取邮箱') }}</summary>
      <p class="settings-section-desc">{{ $t('上面的方式不够用时再用。助手读邮件时，内容会发给你设置的 AI 接口。只读取，不会发送、删除或修改。') }}</p>
      <div class="mail-way">
        <h4>{{ $t('读取内置浏览器里打开的邮件') }}</h4>
        <p class="settings-section-desc">{{ $t('不需要设置。在内置浏览器里自己登录 Outlook.com、163 或 QQ 邮箱，打开一封邮件，再让助手检查。它只读当前打开的那一封，不会自己翻看收件箱。Google 通常不允许在内置浏览器里登录 Gmail。') }}</p>
      </div>
      <div class="mail-way">
        <h4>{{ $t('直接连接 Gmail 或 Outlook') }}</h4>
        <p class="settings-section-desc">{{ $t('需要先在 Google 或 Microsoft 创建你自己的客户端 ID，之后检查新邮件不用打开网页。只申请读取收件箱的权限。') }}</p>
        <p v-if="lost" class="form-error" role="status">{{ $t('以前直接连接的 Gmail 或 Outlook 读不出来了，请重新连接。原来的设置文件会留底，不会被覆盖。') }}</p>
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
      <p class="settings-section-desc">{{ $t('已连接的邮箱会按间隔检查新邮件，没有新邮件时不使用 AI 接口。只在 Coolto 打开时进行。') }}</p>
    </details>
    <MailScheduleLoopDialog v-if="scheduleOpen" :api="api"
      :connections="connections"
      @close="scheduleOpen = false" @started="scheduleOpen = false; emit('started', $event)" />
  </section>
</template>

<style scoped>
.mail-way { display: grid; gap: 3px; margin-top: 6px; }
.mail-advanced { margin: 12px 0 8px; }
.mail-advanced summary { width: fit-content; cursor: pointer; font-size: 12.5px; font-weight: 600; }
.mail-advanced > .settings-section-desc { margin-top: 6px; }
.mail-way h4 { margin: 0; font-size: 12.5px; font-weight: 600; }
.mail-provider:first-of-type { margin-top: 6px; }
</style>
