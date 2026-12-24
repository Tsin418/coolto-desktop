<script setup lang="ts">
import { CircleCheck, ExternalLink, LoaderCircle, Plug, Settings2, TriangleAlert, Unplug } from "@lucide/vue";
import { computed, nextTick, ref, useTemplateRef, watch } from "vue";

import type { DesktopApi, MailConnectionView, MailProviderView } from "@desktop/types";
import MailClientForm from "./MailClientForm.vue";
import { MAIL_CLIENT_GUIDES } from "./mail-client-guides";
import type { MailNotice } from "./use-mail-connections";

const props = defineProps<{
  api: DesktopApi;
  provider: MailProviderView;
  connection?: MailConnectionView | undefined;
  busy?: "connect" | "disconnect" | undefined;
  /** Another mailbox is being connected or disconnected. */
  locked?: boolean;
  error?: string | undefined;
  notice?: MailNotice | undefined;
}>();
const emit = defineEmits<{ connect: []; cancel: []; disconnect: []; changed: [] }>();
const editing = ref(false);
const confirming = ref(false);
const toggle = useTemplateRef<HTMLButtonElement>("toggle");
const guide = computed(() => MAIL_CLIENT_GUIDES[props.provider.provider]);
const leftBehind = computed(() => props.notice?.kind === "disconnected" && !props.notice.accessRevoked);
watch(() => props.connection?.id, () => { confirming.value = false; });

function disconnect(): void {
  if (confirming.value) emit("disconnect");
  confirming.value = !confirming.value;
}
function close(changed: boolean): void {
  editing.value = false;
  if (changed) emit("changed");
  void nextTick(() => toggle.value?.focus());
}
</script>

<template>
  <div class="mail-provider" role="group" :aria-label="guide.name" :data-testid="`mail-provider-${provider.provider}`">
    <div class="mail-provider-row">
      <span class="mail-provider-state">
        <strong>{{ guide.name }}</strong>
        <small v-if="busy === 'connect'" role="status">{{ $t('请在浏览器中登录邮箱') }}</small>
        <small v-else-if="connection?.needsReconnect" class="attention">
          <TriangleAlert :size="13" aria-hidden="true" />{{ connection.accountEmail }} · {{ $t('连接已失效') }}
        </small>
        <small v-else-if="connection"><CircleCheck :size="13" aria-hidden="true" />{{ connection.accountEmail }}</small>
        <small v-else>{{ $t(provider.configured ? '未连接' : '需要先填写客户端 ID') }}</small>
      </span>
      <span class="mail-provider-actions">
        <button v-if="busy === 'connect'" class="secondary-button" type="button" @click="emit('cancel')">{{ $t('取消') }}</button>
        <template v-else>
          <button v-if="provider.configured && (!connection || connection.needsReconnect)" class="secondary-button"
            type="button" :disabled="Boolean(busy) || locked" @click="emit('connect')">
            <Plug :size="14" aria-hidden="true" />{{ $tf(connection ? '重新连接 {provider}' : '连接 {provider}', { provider: guide.name }) }}
          </button>
          <button v-if="connection" class="secondary-button" type="button" :disabled="Boolean(busy) || locked" @blur="confirming = false" @click="disconnect">
            <LoaderCircle v-if="busy === 'disconnect'" class="spin" :size="14" aria-hidden="true" />
            <Unplug v-else :size="14" aria-hidden="true" />{{ $t(confirming ? '再次确认断开' : '断开') }}
          </button>
          <button v-else ref="toggle" class="secondary-button" type="button" :disabled="Boolean(busy) || locked" :aria-expanded="editing"
            @click="editing = !editing">
            <Settings2 :size="14" aria-hidden="true" />{{ $t(provider.configured ? '更改客户端' : '填写客户端 ID') }}
          </button>
        </template>
      </span>
    </div>
    <p v-if="error" class="form-error" role="alert">{{ error }}</p>
    <p v-if="notice" class="mail-provider-notice" role="status">
      <template v-if="notice.kind === 'connected'">{{ $t('已连接。Coolto 只能读取这个邮箱。') }}</template>
      <template v-else-if="notice.accessRevoked">{{ $tf('邮箱已断开，{owner} 那边的访问许可也已撤销。', { owner: guide.owner }) }}</template>
      <template v-else>{{ $tf('邮箱已断开，本机保存的登录凭据已删除。{owner} 那边的记录请在应用权限页面移除。', { owner: guide.owner }) }}</template>
      <button v-if="leftBehind" class="mail-link" type="button" @click="api.shell.openExternal(guide.permissionsUrl)">
        {{ $tf('打开 {owner} 应用权限页面', { owner: guide.owner }) }}<ExternalLink :size="12" aria-hidden="true" />
      </button>
    </p>
    <MailClientForm v-if="editing && !connection" :api="api" :provider="provider" @close="close(false)" @saved="close(true)" />
  </div>
</template>

<style scoped>
.mail-provider { display: grid; gap: 8px; padding: 10px 0; border-top: 1px solid var(--border); }
.mail-provider-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 12px; }
.mail-provider-state { display: grid; gap: 2px; min-width: 0; font-size: 12.5px; }
.mail-provider-state small { display: inline-flex; align-items: center; gap: 4px; color: var(--muted); font-size: 12px; overflow-wrap: anywhere; }
.mail-provider-state small svg { flex: none; }
.mail-provider-state small.attention { color: var(--text); }
.mail-provider-state small.attention svg { color: var(--warning); }
.mail-provider-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.mail-provider-actions .secondary-button { gap: 5px; }
.mail-provider-notice { margin: 0; color: var(--text-soft); font-size: 12px; line-height: 1.5; }
.mail-link { display: inline-flex; align-items: center; gap: 3px; padding: 0; background: transparent; color: var(--text);
  font: inherit; text-decoration: underline; text-underline-offset: 2px; }
</style>
