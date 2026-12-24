<script setup lang="ts">
import { MailPlus } from "@lucide/vue";
import { ref } from "vue";

import type { DesktopApi, MailboxView } from "@desktop/types";
import MailboxConnectDialog from "./MailboxConnectDialog.vue";
import MailboxRow from "./MailboxRow.vue";
import { useMailboxes } from "./use-mailboxes";

const props = defineProps<{ api: DesktopApi }>();
const mail = useMailboxes(props.api);
const { state, error } = mail;
/** The mailbox that gets a new code, or `true` for another mailbox. */
const connecting = ref<MailboxView | true>();
</script>

<template>
  <div class="mailbox-settings">
    <h4>{{ $t('连接邮箱，自动发现通知') }}</h4>
    <p class="settings-section-desc">{{ $t('支持用授权码连接 QQ、163、126、企业邮箱、Gmail 等。Coolto 大约每 20 分钟看一次新邮件，只读取，不改动也不发送；内容留在这台电脑，不会自动发给 AI 模型。发现的通知放在「今天」，你核对后才写入。') }}</p>
    <p v-if="state?.lost" class="form-error" role="status">{{ $t('以前连接的邮箱读不出来了（换了系统账户或密钥丢失时会这样），请重新连接。原来的设置文件会留底，不会被覆盖。') }}</p>
    <MailboxRow v-for="mailbox in state?.mailboxes" :key="mailbox.id" :mailbox="mailbox" :checking="state!.checking"
      @check="mail.check(mailbox.id)" @renew="connecting = mailbox" @disconnect="mail.disconnect(mailbox.id)" />
    <label v-if="state?.mailboxes.length" class="settings-toggle">
      <input type="checkbox" :checked="state.notify" @change="mail.setNotify(($event.target as HTMLInputElement).checked)">
      <span><strong>{{ $t('发现通知时弹出系统提醒') }}</strong></span>
    </label>
    <div class="settings-section-actions">
      <button class="secondary-button" type="button" data-testid="mailbox-add" @click="connecting = true">
        <MailPlus :size="14" aria-hidden="true" />{{ $t(state?.mailboxes.length ? '再连接一个邮箱' : '连接邮箱') }}</button>
    </div>
    <p v-if="error" class="form-error" role="alert">{{ error }}</p>
    <MailboxConnectDialog v-if="connecting" :api="api" :mailbox="connecting === true ? undefined : connecting"
      @close="connecting = undefined" />
  </div>
</template>

<style scoped>
.mailbox-settings { display: grid; gap: 6px; margin: 6px 0 14px; }
.mailbox-settings h4 { margin: 0; font-size: 12.5px; font-weight: 600; }
.mailbox-settings .settings-section-actions { margin-top: 4px; }
.mailbox-settings .settings-toggle { margin-top: 4px; }
</style>
