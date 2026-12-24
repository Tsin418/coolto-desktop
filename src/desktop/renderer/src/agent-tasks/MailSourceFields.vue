<script setup lang="ts">
import type { MailConnectionView } from "@desktop/types";
import { WEBMAIL_PROVIDERS, type WebmailProviderId } from "../../../../inbox-signals/webmail-providers.js";
import DialogSelect from "../components/DialogSelect.vue";
import { translate } from "../i18n/locale";
import { MAIL_CLIENT_GUIDES } from "../mail/mail-client-guides";

defineProps<{ connections: MailConnectionView[] }>();
const browserWebmail = defineModel<boolean>("browserWebmail", { required: true });
const webmail = defineModel<WebmailProviderId>("webmail", { required: true });
const mailConnectionIds = defineModel<string[]>("mailConnectionIds", { required: true });
const sites = WEBMAIL_PROVIDERS.map((item) => ({ value: item.id, label: translate(item.name) }));

function toggle(id: string, checked: boolean): void {
  const others = mailConnectionIds.value.filter((item) => item !== id);
  mailConnectionIds.value = checked ? [...others, id] : others;
}
</script>

<template>
  <fieldset><legend>{{ $t('邮件来源') }}</legend>
    <label v-for="connection in connections" :key="connection.id" class="loop-check-row">
      <input type="checkbox" :checked="mailConnectionIds.includes(connection.id)" :disabled="connection.needsReconnect"
        @change="toggle(connection.id, ($event.target as HTMLInputElement).checked)" />
      <span><strong>{{ MAIL_CLIENT_GUIDES[connection.provider].name }}</strong>
        <small>{{ connection.accountEmail }}{{ connection.needsReconnect ? ` · ${$t('连接已失效')}` : '' }}</small></span>
    </label>
    <label class="loop-check-row"><input v-model="browserWebmail" type="checkbox" />
      <span><strong>{{ $t('读取内置浏览器里打开的邮件') }}</strong><small>{{ $t('先自己登录并打开邮件，再启动。每次只读当前打开的那一封。') }}</small></span></label>
    <label v-if="browserWebmail"><span>{{ $t('邮箱网站') }}</span>
      <DialogSelect :model-value="webmail" :options="sites" :aria-label="$t('邮箱网站')"
        @update:model-value="webmail = $event as WebmailProviderId" /></label>
  </fieldset>
</template>
