<script setup lang="ts">
import type { PreferenceDesktopView } from "@desktop/types";
import { translate, translateFormat } from "../i18n/locale";
import { keyText, valueText } from "../preference/preference-form";

export type PreferenceRowAction = "disable" | "enable" | "delete" | "accept-server" | "reapply";

const props = defineProps<{ item: PreferenceDesktopView; busy?: boolean }>();
defineEmits<{ edit: []; action: [action: PreferenceRowAction] }>();

function statusText(): string {
  const { item } = props;
  const parts = [translate(expired() ? "已过期" : item.status === "disabled" ? "已停用" : "已启用")];
  if (item.scope.targetFingerprint) parts.push(translate("只用于主要求职目标"));
  if (item.source === "behavior_confirmed") parts.push(translate("来自行为建议"));
  parts.push(item.localUsage?.useCount
    ? translateFormat("用过 {count} 次", { count: item.localUsage.useCount }) : translate("还没有用到"));
  return parts.join(" · ");
}
function expired(): boolean {
  return Boolean(props.item.expiresAt && Date.parse(props.item.expiresAt) <= Date.now());
}
function canAcceptServer(): boolean {
  const issue = props.item.syncIssue;
  return !!issue && issue.serverVersion > 0 && issue.serverOperation !== null;
}
function canReapply(): boolean {
  const issue = props.item.syncIssue;
  return !!issue && issue.serverOperation === "upsert" && issue.serverPreference !== null;
}
</script>

<template>
  <article class="preference-row">
    <div class="preference-row-main">
      <strong>{{ keyText(item.key) }}</strong>
      <span>{{ valueText(item.value) }}</span>
      <small class="preference-status">{{ statusText() }}</small>
      <p v-if="item.syncIssue" class="preference-conflict">{{ $t('这条偏好有两个不同的版本；可采用另一版本，或重新应用本机规则。') }}</p>
    </div>
    <div class="preference-row-actions">
      <template v-if="!item.syncIssue">
        <button class="small-secondary-button" type="button" :disabled="busy" @click="$emit('edit')">{{ $t('编辑') }}</button>
        <button v-if="item.status === 'active'" class="small-secondary-button" type="button" :disabled="busy" @click="$emit('action', 'disable')">{{ $t('停用') }}</button>
        <button v-else class="small-secondary-button" type="button" :disabled="busy" @click="$emit('action', 'enable')">{{ $t('重新启用') }}</button>
        <button class="small-secondary-button danger-text" type="button" :disabled="busy" @click="$emit('action', 'delete')">{{ $t('删除') }}</button>
      </template>
      <button v-if="canAcceptServer()" class="small-secondary-button" type="button" :disabled="busy" @click="$emit('action', 'accept-server')">{{ $t('采用另一版本') }}</button>
      <button v-if="canReapply()" class="small-secondary-button" type="button" :disabled="busy" @click="$emit('action', 'reapply')">{{ $t('重新应用本地') }}</button>
    </div>
  </article>
</template>
