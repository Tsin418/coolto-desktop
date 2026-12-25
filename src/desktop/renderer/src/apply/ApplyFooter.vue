<script setup lang="ts">
import { Check, Copy, Download, Globe, Mail, SquarePen } from "@lucide/vue";
import { computed, nextTick, useId, useTemplateRef, watch } from "vue";

import type { ApplyWay, JobRepositoryJd } from "@desktop/types";
import { joinSentences, translate, translateFormat } from "../i18n/locale";
import { shortDate } from "../job-assets/job-repository-labels";
import { connectModel } from "../settings/open-settings";
import { firstClick } from "./first-click";
import type { ApplyResumeOption } from "./apply-resume-options";
import ApplyLinkField from "./ApplyLinkField.vue";
import type { ApplyActions } from "./use-apply-actions";

const props = defineProps<{ job: JobRepositoryJd; way: ApplyWay; resume: ApplyResumeOption | undefined; actions: ApplyActions }>();
const emit = defineEmits<{ saved: [] }>();
const { busy, company, done, error, recordApplied, repeated, start, started } = props.actions;
const companyId = useId();
/** Asked in the place of the button that was pressed, until the record needs a second answer. */
const naming = computed(() => company.value !== undefined && repeated.value === undefined);
const nameInput = useTemplateRef<HTMLInputElement>("nameInput");
watch(naming, async (value) => {
  await nextTick();
  (value ? nameInput : record).value?.focus();
});
function submitName(): void { void recordApplied(false); }

const main = computed(() => ({
  web: { icon: Globe, label: "打开申请页面", ready: Boolean(props.job.sourceUrl) },
  chat: { icon: Copy, label: props.job.sourceUrl ? "复制并打开岗位页" : "复制打招呼的话", ready: true },
  email: { icon: Mail, label: props.resume ? "打开邮件并备好附件" : "打开邮件", ready: true },
  referral: { icon: Copy, label: "复制内推请求", ready: true },
  offline: { icon: Download, label: "导出简历去打印", ready: Boolean(props.resume) },
})[props.way]);
const needsLink = computed(() => props.way === "web" && !props.job.sourceUrl);
const blocked = computed(() => main.value.ready || needsLink.value ? "" : translate("先选一份简历。"));
// The button that could not be pressed is the next thing to do once the address is in.
const opener = useTemplateRef<HTMLButtonElement>("opener");
watch(() => props.job.sourceUrl, async (now, before) => {
  if (!now || before) return;
  await nextTick();
  opener.value?.focus();
});
const cancel = useTemplateRef<HTMLButtonElement>("cancel");
const record = useTemplateRef<HTMLButtonElement>("record");
// Each of these takes the place of the button that was just pressed.
watch(repeated, async (value) => {
  await nextTick();
  (value === undefined ? record : cancel).value?.focus();
});
const last = computed(() => props.job.applications[0]);
const already = computed(() => last.value
  ? translateFormat("{date} 已经记录过一次投递。", { date: shortDate(last.value.appliedAt ?? last.value.createdAt) }) : "");
</script>

<template>
  <footer class="apply-footer">
    <p v-if="error" class="form-error" role="alert">{{ $t(error) }}</p>
    <p v-else-if="done" class="apply-done">{{ done }}</p>
    <p v-else-if="blocked" class="apply-note">{{ blocked }}</p>
    <p v-if="actions.noModel.value" class="apply-warning" role="alert">
      {{ $t('还没有连接模型，没法帮你填。连接后再点一次，也可以自己填。') }}
      <button class="repository-link-action" type="button" @click="connectModel()">{{ $t('去连接') }}</button>
    </p>
    <p v-if="repeated !== undefined" class="apply-warning" role="alert">{{ joinSentences(already || $t('同一份简历已经投过这个岗位。'), $t('仍要再记一次吗？')) }}</p>
    <p v-else-if="already" class="apply-note">{{ already }}</p>
    <ApplyLinkField v-if="needsLink" :key="job.id" :jd-id="job.id" @saved="emit('saved')" />
    <form v-if="naming" class="apply-company" @submit.prevent="submitName">
      <label :for="companyId">{{ $t('这个岗位没写公司名，填上就能记录。') }}</label>
      <div class="apply-row">
        <input :id="companyId" ref="nameInput" v-model="company" maxlength="300" required :placeholder="$t('公司名')" autocomplete="off" />
        <button class="primary-button" type="submit" :disabled="Boolean(busy) || !company?.trim()">{{ $t('记录投递') }}</button>
        <button class="secondary-button" type="button" @click="company = undefined">{{ $t('取消') }}</button>
      </div>
    </form>
    <div v-else class="apply-row">
      <button ref="opener" :class="started || repeated !== undefined ? 'secondary-button' : 'primary-button'" class="icon-label" type="button" :disabled="!main.ready || Boolean(busy)" @click="start">
        <component :is="main.icon" :size="15" aria-hidden="true" />{{ $t(busy === 'start' ? '正在准备…' : main.label) }}
      </button>
      <button v-if="(way === 'web' || way === 'referral') && job.sourceUrl && repeated === undefined" class="secondary-button icon-label" type="button"
        :disabled="Boolean(busy)" :title="$t('打开申请页面，用你的资料填写；每一项由你核对，提交由你自己点')" @click="actions.fillForm">
        <SquarePen :size="15" aria-hidden="true" />{{ $t('帮我填这张表') }}
      </button>
      <template v-if="repeated !== undefined">
        <button ref="cancel" class="secondary-button" type="button" @click="repeated = undefined">{{ $t('取消') }}</button>
        <button class="primary-button" type="button" :disabled="Boolean(busy)" @click="recordApplied(true)">{{ $t('再记一次') }}</button>
      </template>
      <button v-else ref="record" :class="started ? 'primary-button' : 'secondary-button'" class="icon-label" type="button" :disabled="Boolean(busy)" @click="firstClick($event, () => recordApplied(false))">
        <Check :size="15" aria-hidden="true" />{{ $t('我投了') }}
      </button>
    </div>
  </footer>
</template>
