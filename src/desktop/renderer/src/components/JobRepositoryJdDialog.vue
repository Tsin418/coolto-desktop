<script setup lang="ts">
import { ListChecks } from "@lucide/vue";
import { computed, nextTick, ref, watch } from "vue";

import type { JdFormInput, JdWriteProposal, JobRepositoryJd } from "@desktop/types";
import { pastedLinks } from "../../../../jd/page/link-list";
import { MAX_JD_REQUIREMENT_LINES } from "../../../../jd/requirement-lines";
import type { PostingPart } from "../../../../jd/several-postings";
import { useEscapeLayer } from "../composables/use-escape-layer";
import { translate, translateFormat } from "../i18n/locale";
import {
  emptyJdForm,
  fillFromText,
  jdFormOf,
  requirementCount,
  toJdFormInput,
  type JdFormField,
} from "../job-assets/jd-form";
import { jobOptionLabel } from "../job-assets/job-repository-labels";
import { useJdSource } from "../job-assets/use-jd-source";
import { useJdTextInput } from "../job-assets/use-jd-text-input";
import type { JdSeed } from "../paste-job/paste-seed";
import DialogMissing from "./DialogMissing.vue";
import JdLinkList from "./JdLinkList.vue";
import JdPicture from "./JdPicture.vue";
import JdSourceHelp from "./JdSourceHelp.vue";

const props = defineProps<{
  jd?: JobRepositoryJd | undefined;
  /** What was pasted or dropped outside the form, to start a new job with. */
  seed?: JdSeed | undefined;
  /** What is left of a text with several jobs, after one of them was saved. */
  parts?: PostingPart[] | undefined;
  /** Set when a similar job is already saved and the user has to decide. */
  proposal?: JdWriteProposal | undefined;
  busy?: boolean;
  error?: string | undefined;
}>();
const emit = defineEmits<{
  close: [];
  save: [input: JdFormInput, rest: PostingPart[]];
  confirm: [];
  back: [];
  existing: [jdId: string];
  /** Jobs of a list were saved from inside the dialog, which stays open. */
  listed: [];
}>();

const form = ref(props.jd ? jdFormOf(props.jd) : emptyJdForm());
const untouched = JSON.stringify(form.value);
const typed = new Set<JdFormField>(props.jd
  ? ["title", "company", "location", "sourceUrl", "required", "preferred"] : []);
const source = useJdSource(form, typed, !props.jd);
const { reading, notice, failedLink, browserHelps, link, choices, chosen, leftOut, rest } = source;
/** Several jobs and none of them open: the list has its own button, and the fields of one job are away. */
const listing = computed(() => choices.value.length > 0 && chosen.value === undefined);
if (props.parts?.length) source.resume(props.parts);
/** The next job of a text appears by itself: a second Enter must not save it unread. */
let unread = Boolean(props.parts?.length);
/** Text that was handed over rather than typed; the saved job says so. */
const pastes = ref(props.seed || props.parts?.length ? 1 : 0);
function submit(): void {
  if (props.proposal) return emit("confirm");
  if (listing.value) return void help.value?.save();
  const sourceKind = source.kind(pastes.value > 0);
  emit("save", { ...toJdFormInput(form.value), ...sourceKind ? { sourceKind } : {} }, rest.value);
}
useEscapeLayer(() => true, () => emit("close"), { dialog: true });
// The question holds no input of its own, so Escape always answers it; the text is still in the form.
useEscapeLayer(() => Boolean(props.proposal), () => emit("back"), { dialog: true });

/** An answer to the last attempt says nothing about what was typed since. */
const shownError = ref(props.error);
watch(() => props.error, (error) => { shownError.value = error; });
watch(form, () => { shownError.value = undefined; }, { deep: true });

const existingButton = ref<HTMLButtonElement>();
const saveButton = ref<HTMLButtonElement>();
const textInput = ref<HTMLTextAreaElement>();
const pictures = ref<InstanceType<typeof JdPicture>>();
const linkInput = ref<HTMLInputElement>();
const titleInput = ref<HTMLInputElement>();
const companyInput = ref<HTMLInputElement>();
const help = ref<{ focus(): void; save(): void }>();
const { original, closed, typedIn, fillFrom, onPaste, onRepeat, onDrop, useOriginal } = useJdTextInput({
  form, typed, source, editing: Boolean(props.jd), seed: props.seed,
  pictures, textInput, titleInput, companyInput, saveButton, help,
});
const duplicate = computed(() => props.proposal?.duplicate);
const count = computed(() => requirementCount(form.value));
const requirementText = computed(() => count.value
  ? translateFormat(count.value < MAX_JD_REQUIREMENT_LINES ? "{count} 条，可修改" : "{count} 条，已到上限，可修改", { count: count.value })
  : translate("没有识别到，可手动填写"));
const duplicateReason = computed(() => translate({
  same_text: "正文相同", same_url: "链接相同", same_title_company: "公司和岗位名称相同",
}[duplicate.value?.reason ?? "same_text"]));
const missing = computed(() => [
  ...form.value.rawText.trim() ? [] : ["岗位描述"], ...form.value.title.trim() ? [] : ["岗位名称"],
]);
const valid = computed(() => !missing.value.length);
/** A list of links is saved row by row; the fields of one job have no part in it. */
const links = computed(() => props.jd ? [] : pastedLinks(form.value.rawText));
const fields = computed(() => !links.value.length && !listing.value);

// The pressed button is disabled while saving and loses the focus, so each answer places it anew.
// A duplicate is asked about in the same dialog: a second Enter must not save it.
watch(() => props.busy ? "busy" : duplicate.value ? "asked" : props.error ?? "form", async (now) => {
  await nextTick();
  if (now === "busy") return;
  if (now === "asked") existingButton.value?.focus();
  else if (unread) textInput.value?.focus();
  else (/链接|\blink\b/iu.test(now) ? linkInput : saveButton).value?.focus();
  unread = false;
});
watch(() => form.value.rawText, () => {
  if (!props.jd) form.value = fillFromText(form.value, typed, source.whole.value ? [] : undefined);
});

/** A cleared field may be filled from the text again. */
function onInput(field: JdFormField): void {
  typedIn(field);
  if (props.jd || form.value[field].trim()) typed.add(field);
  else typed.delete(field);
}

function extractAgain(): void {
  form.value = fillFromText(form.value, new Set(["title", "company", "location", "sourceUrl"]));
}

/** The job is taken over in the browser now; a dialog holding nothing but the link would be left behind. */
function leaveForBrowser(): void {
  if (!props.jd && !form.value.title.trim() && !form.value.company.trim()) emit("close");
}

/** A click beside the dialog is easily made by accident; it must not throw away input. */
function closeFromOutside(): void {
  if (props.busy || props.proposal || JSON.stringify(form.value) !== untouched) return;
  emit("close");
}
</script>

<template>
  <div class="dialog-backdrop" @mousedown.self="closeFromOutside">
    <form
      class="dialog-card tracker-create-dialog"
      role="dialog"
      aria-modal="true"
      aria-labelledby="jd-dialog-title"
      @paste="onRepeat"
      @submit.prevent="submit"
    >
      <template v-if="proposal && duplicate">
        <h2 id="jd-dialog-title">{{ $t('仓库里已有相似的岗位') }}</h2>
        <p>{{ $tf('“{title}”已经保存过（{reason}）。可以打开它，也可以仍然另存一份。', { title: jobOptionLabel(duplicate), reason: duplicateReason }) }}</p>
      </template>
      <template v-else>
        <h2 id="jd-dialog-title">{{ jd ? $t('编辑岗位') : $t('添加岗位') }}</h2>
        <p v-if="jd">{{ $t('修改正文或要求后，用旧内容做的匹配报告会标为已失效，可以重新匹配。') }}</p>
        <p v-else>{{ $t('粘贴岗位描述或岗位链接（几个链接可以一起粘），能识别的内容会自动填好；只有描述和岗位名称必填。') }}</p>
        <div class="tracker-form-stack">
          <label>
            <span>{{ $t('岗位描述') }} *</span>
            <textarea ref="textInput" v-model="form.rawText" :autofocus="!seed" :rows="links.length ? 5 : 8" maxlength="50000" required @paste="pastes += 1; onPaste($event)" @drop="pastes += 1; onDrop($event)" />
          </label>
          <p v-if="closed" class="jd-page-note" role="status">{{ $tf('页面上写着“{notice}”，请确认还要不要收下。', { notice: closed }) }}</p>
          <p v-if="original" class="jd-page-note" role="status">
            {{ $t('已从整页文字里取出这个岗位，请核对。') }}
            <button type="button" class="repository-link-action" @click="useOriginal">{{ $t('改用整页原文') }}</button>
          </p>
          <JdPicture v-if="!jd" ref="pictures" v-model="form.rawText" />
        </div>
        <JdLinkList v-if="links.length" :links="links" :pastes="pastes" @saved="emit('listed')" />
        <JdSourceHelp
          v-else
          ref="help"
          :link="link"
          :reading="reading"
          :notice="notice"
          :failed-link="failedLink"
          :browser-helps="browserHelps"
          :choices="choices"
          :chosen="chosen"
          :left-out="leftOut"
          :tip="!jd && !form.rawText.trim()"
          @read="fillFrom(source.read($event))"
          @choose="fillFrom(source.choose($event))"
          @toggle="source.toggle"
          @whole="fillFrom(source.takeWhole())"
          @cancel="source.cancel()"
          @saved="emit('listed')"
          @done="emit('close')"
          @opened="leaveForBrowser"
        />
        <div v-if="fields" class="tracker-form-grid jd-form-grid">
          <label><span>{{ $t('岗位名称') }} *</span><input ref="titleInput" v-model="form.title" maxlength="300" required
            :placeholder="!jd && form.rawText.trim() ? $t('没认出，请填上') : undefined" @input="onInput('title')" /></label>
          <label><span>{{ $t('公司') }}</span><input ref="companyInput" v-model="form.company" maxlength="300"
            :placeholder="!jd && form.rawText.trim() ? $t('没认出，填上或按回车跳过') : undefined" @input="onInput('company')" /></label>
          <label><span>{{ $t('地点') }}</span><input v-model="form.location" maxlength="300" @input="onInput('location')" /></label>
          <label><span>{{ $t('岗位链接') }}</span><input ref="linkInput" v-model="form.sourceUrl" inputmode="url" maxlength="4096" placeholder="https://" @input="onInput('sourceUrl')" /></label>
        </div>
        <details v-if="fields" class="tracker-form-more">
          <summary>{{ $t('岗位要求') }} · {{ requirementText }}</summary>
          <div class="tracker-form-stack">
            <label>
              <span>{{ $t('职责和必备要求（每行一条）') }}</span>
              <textarea v-model="form.required" rows="5" @input="onInput('required')" />
            </label>
            <label>
              <span>{{ $t('加分项（每行一条）') }}</span>
              <textarea v-model="form.preferred" rows="2" @input="onInput('preferred')" />
            </label>
            <button v-if="jd" class="secondary-button icon-label jd-form-extract" type="button" @click="extractAgain">
              <ListChecks :size="14" aria-hidden="true" />{{ $t('从正文重新识别') }}
            </button>
          </div>
        </details>
      </template>
      <p v-if="shownError" class="tracker-dialog-error" role="alert">{{ shownError }}</p>
      <div class="dialog-actions">
        <DialogMissing v-if="!proposal && fields" :missing="missing" />
        <button class="secondary-button" type="button" :disabled="busy" @click="proposal ? emit('back') : emit('close')">
          {{ proposal ? $t('返回修改') : links.length ? $t('关闭') : $t('取消') }}
        </button>
        <button v-if="proposal && duplicate" ref="existingButton" class="secondary-button" type="button" :disabled="busy" @click="emit('existing', duplicate.jdId)">
          {{ $t('打开已有岗位') }}
        </button>
        <button v-if="fields" ref="saveButton" class="primary-button" type="submit" :disabled="busy || !valid">
          {{ busy ? $t('正在保存…') : proposal ? $t('仍然保存') : $t('保存') }}
        </button>
      </div>
    </form>
  </div>
</template>
