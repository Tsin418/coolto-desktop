<script setup lang="ts">
import { X } from "@lucide/vue";
import { computed, nextTick, onMounted, ref, watch } from "vue";

import type { DesktopApi } from "@desktop/types";
import {
  PROFILE_FORM_FIELDS,
  profileFormErrors,
  type ProfileFormDraft,
  type ProfileFormErrors,
} from "../profile/profile-form";
import type { ProfileDialogRequest } from "../profile/open-profile-dialog";
import { profileCareerDiffs, profileText as text } from "../profile/profile-text";
import { useProfileDialog } from "../profile/use-profile-dialog";
import type { ResumeContactField } from "../../../../resume/contracts/profile-contact";
import DialogSelect from "./DialogSelect.vue";
import ProfileDialogView from "./ProfileDialogView.vue";
import ProfileSyncBanner from "./ProfileSyncBanner.vue";
import ProfileTargetEditor from "./ProfileTargetEditor.vue";
import { useProfileSelectOptions } from "../profile/profile-select-options";
import { isImeComposing } from "../lib/ime-keyboard";

const props = defineProps<{ api: DesktopApi; request?: ProfileDialogRequest | undefined }>();
const emit = defineEmits<{ close: [] }>();
const state = useProfileDialog(props.api);
const errors = ref<ProfileFormErrors>({});
const dialog = ref<HTMLElement>();
const { careerStageOptions, languageOptions, resumeStyleOptions } = useProfileSelectOptions(state.draft);
/** An empty profile must not read as "saved". */
/** "Saved" would be wrong above an empty profile and above changes still being typed. */
const nothingSaved = computed(() => state.profile.value?.syncStatus === "pending"
  && (state.editing.value || PROFILE_FORM_FIELDS.every((field) => !state.profile.value?.[field.key])));
const changedFields = computed(() => PROFILE_FORM_FIELDS.filter((field) =>
  state.proposal.value?.next?.[field.key] !== state.proposal.value?.current[field.key]));
const careerDiffs = computed(() => {
  const proposal = state.proposal.value;
  return proposal?.next ? profileCareerDiffs(proposal.current, proposal.next) : [];
});

onMounted(() => { void state.load().then(() => {
  if (props.request?.field) return beginEdit(props.request.field);
  focusInitial();
}); });
// Asked for again while already open, for example from a second message about contact data.
watch(() => props.request, (request) => { if (request?.field && !state.proposal.value) void beginEdit(request.field); });
watch(() => state.draft.value?.careerTargets, () => { delete errors.value.careerTargets; });
watch(state.editing, (editing) => { if (!editing) void nextTick(focusInitial); });
watch(state.proposal, () => { void nextTick(focusInitial); });
// A button that was disabled while saving could not take the focus then.
watch(state.busy, (busy) => { if (!busy) void nextTick(() => {
  if (document.activeElement === dialog.value || document.activeElement === document.body) focusInitial();
}); });

function setField(key: keyof ProfileFormDraft, value: string): void {
  if (!state.draft.value) return;
  state.draft.value = { ...state.draft.value, [key]: value };
  delete errors.value[key];
}

function patch(key: keyof ProfileFormDraft, event: Event): void {
  setField(key, (event.target as HTMLInputElement).value);
}

async function beginEdit(field?: ResumeContactField): Promise<void> {
  if (!state.editing.value) state.beginEdit();
  await nextTick();
  focusField(field ?? "fullName");
}

function focusField(field: string): void {
  dialog.value?.querySelector<HTMLElement>(`[data-profile-field="${field}"]`)?.focus();
}

async function review(): Promise<void> {
  if (!state.draft.value) return;
  errors.value = profileFormErrors(state.draft.value);
  const first = PROFILE_FORM_FIELDS.find((field) => errors.value[field.key])?.key
    ?? Object.keys(errors.value)[0];
  if (first) {
    await nextTick();
    focusField(first);
    return;
  }
  await state.prepare();
}

function dismiss(): void { emit("close"); }
/** A stray click beside the dialog must not throw away what was typed. */
function dismissFromBackdrop(): void { if (!state.dirty.value) dismiss(); }
/** The control of the step on screen, before the close button they all share. */
function focusInitial(): void {
  [...dialog.value?.querySelectorAll<HTMLElement>("[data-profile-initial-focus]") ?? []].at(-1)?.focus();
}
function keydown(event: KeyboardEvent): void {
  if (isImeComposing(event)) return;
  if (event.key === "Escape") {
    event.preventDefault(); dismiss(); return;
  }
  if (event.key !== "Tab" || !dialog.value) return;
  const focusable = [...dialog.value.querySelectorAll<HTMLElement>(
    "button:not(:disabled), input:not(:disabled), select:not(:disabled), [tabindex]:not([tabindex='-1'])",
  )].filter((element) => !element.hidden);
  const first = focusable[0]; const last = focusable.at(-1);
  if (!first || !last) return;
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault(); last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault(); first.focus();
  }
}
</script>

<template>
  <div class="dialog-backdrop profile-dialog-backdrop" @mousedown.self="dismissFromBackdrop">
    <section ref="dialog" class="dialog-card profile-dialog" role="dialog" aria-modal="true"
      :data-unsaved="String(state.dirty.value)"
      aria-labelledby="profile-dialog-title"
      tabindex="-1" @keydown="keydown">
      <header class="profile-dialog-header">
        <h2 id="profile-dialog-title">{{ $t('个人信息') }}</h2>
        <button class="icon-button" type="button" data-profile-initial-focus :aria-label="$t('关闭个人信息')" :title="$t('关闭')" @click.stop="dismiss">
          <X :size="17" :stroke-width="1.8" aria-hidden="true" />
        </button>
      </header>

      <div class="profile-dialog-body">
        <p v-if="state.error.value" class="profile-dialog-error" role="alert">{{ $t(state.error.value) }}</p>
        <p v-if="!state.profile.value && !state.error.value" class="profile-dialog-loading" role="status">{{ $t('正在加载个人信息…') }}</p>

        <template v-else-if="state.profile.value">
          <ProfileSyncBanner
            v-if="state.profile.value.syncStatus !== 'clean' && !nothingSaved"
            :status="state.profile.value.syncStatus"
            :busy="state.busy.value"
            @accept-server="state.acceptServer"
          />

          <div v-if="state.proposal.value" class="profile-dialog-stage" aria-live="polite">
          <div class="profile-proposal profile-dialog-scroll app-scrollbar">
          <h3>{{ state.proposal.value.kind === 'accept_server' ? $t('确认采用另一版本') : $t('确认个人信息修改') }}</h3>
          <p>{{ state.proposal.value.kind === 'accept_server' ? $t('确认后将用另一版本替换当前个人信息。') : $t('确认后保存到这台电脑。') }}</p>
          <dl class="profile-proposal-changes">
            <div v-for="field in changedFields" :key="field.key">
              <dt>{{ $t(field.label) }}</dt>
              <dd>
                <span>{{ text(state.proposal.value.current[field.key]) }}</span>
                <span class="profile-proposal-arrow" aria-hidden="true">→</span>
                <span>{{ text(state.proposal.value.next?.[field.key]) }}</span>
              </dd>
            </div>
          </dl>
          <dl v-if="careerDiffs.length" class="profile-proposal-career-diff" :aria-label="$t('职业背景变更')"><div v-for="field in careerDiffs" :key="field.key"><dt>{{ $t(field.key) }}</dt><dd><span>{{ field.before }}</span><span class="profile-proposal-arrow" aria-hidden="true">→</span><span>{{ field.after }}</span></dd></div></dl>
          </div>
          <footer class="profile-dialog-footer">
            <div class="dialog-actions">
              <button class="secondary-button" type="button" data-profile-initial-focus :disabled="state.busy.value" @click="state.backToEdit">{{ $t('返回修改') }}</button>
              <button class="primary-button" type="button" :disabled="state.busy.value" @click="state.confirm">{{ state.busy.value ? $t('正在保存…') : $t('确认并保存') }}</button>
            </div>
          </footer>
          </div>

          <form v-else-if="state.editing.value && state.draft.value" class="profile-dialog-stage" novalidate @submit.prevent="review">
          <div class="profile-form profile-dialog-scroll app-scrollbar">
          <p class="profile-form-hint">{{ $t('姓名、电话和邮箱会写在每份简历的开头，必须填写；其他内容可以稍后补充。') }}</p>
          <section class="profile-subsection"><h3>{{ $t('联系方式') }}</h3><div class="profile-form-grid">
            <label v-for="field in PROFILE_FORM_FIELDS" :key="field.key" class="profile-form-field">
              <span>{{ $t(field.label) }}<b v-if="field.required" aria-hidden="true"> *</b></span>
              <input :data-profile-field="field.key" :data-profile-initial-focus="field.key === 'fullName' ? '' : undefined" :type="field.type ?? 'text'" :value="state.draft.value[field.key]" :autocomplete="field.autocomplete" :aria-required="field.required" :aria-invalid="Boolean(errors[field.key])" :aria-describedby="errors[field.key] ? `profile-error-${field.key}` : undefined" :disabled="state.busy.value" @input="patch(field.key, $event)">
              <small v-if="errors[field.key]" :id="`profile-error-${field.key}`" class="profile-field-error" aria-hidden="true">{{ $t(errors[field.key]!) }}</small>
            </label>
          </div></section>
          <section class="profile-subsection"><h3>{{ $t('当前职业') }}</h3><div class="profile-form-grid">
            <label class="profile-form-field"><span>{{ $t('当前职位') }}</span><input data-profile-field="currentTitle" :value="state.draft.value.currentTitle" :disabled="state.busy.value" @input="patch('currentTitle', $event)"></label>
            <label class="profile-form-field"><span>{{ $t('当前公司') }}</span><input data-profile-field="currentCompany" :value="state.draft.value.currentCompany" :disabled="state.busy.value" @input="patch('currentCompany', $event)"></label>
            <label class="profile-form-field"><span>{{ $t('工作年限') }}</span><input data-profile-field="yearsOfExperience" type="number" min="0" max="80" step="1" :value="state.draft.value.yearsOfExperience" :aria-invalid="Boolean(errors.yearsOfExperience)" :aria-describedby="errors.yearsOfExperience && 'profile-error-yearsOfExperience'" :disabled="state.busy.value" @input="patch('yearsOfExperience', $event)"><small v-if="errors.yearsOfExperience" id="profile-error-yearsOfExperience" class="profile-field-error" aria-hidden="true">{{ $t(errors.yearsOfExperience) }}</small></label>
            <label class="profile-form-field"><span>{{ $t('职业阶段') }}</span><DialogSelect data-profile-field="careerStage" :model-value="state.draft.value.careerStage" :options="careerStageOptions" :disabled="state.busy.value" @update:model-value="setField('careerStage', $event)" /></label>
          </div></section>
          <div data-profile-field="careerTargets"><ProfileTargetEditor :targets="state.draft.value.careerTargets" :disabled="state.busy.value" :error="errors.careerTargets" @add="state.addTarget" @update="state.updateTarget" @remove="state.removeTarget" @primary="state.setPrimary" /></div>
          <section class="profile-subsection"><h3>{{ $t('简历默认值') }}</h3><div class="profile-form-grid">
            <label class="profile-form-field"><span>{{ $t('默认语言') }}</span><DialogSelect :model-value="state.draft.value.preferredLanguage" :options="languageOptions" :disabled="state.busy.value" @update:model-value="setField('preferredLanguage', $event)" /></label>
            <label class="profile-form-field"><span>{{ $t('默认风格') }}</span><DialogSelect :model-value="state.draft.value.resumeStyle" :options="resumeStyleOptions" :disabled="state.busy.value" @update:model-value="setField('resumeStyle', $event)" /></label>
          </div><p class="profile-form-hint">{{ $t('之后生成的简历默认使用。在对话里说一声，就可以只改这一次。') }}</p></section>
          </div>
          <footer class="profile-dialog-footer">
            <div class="dialog-actions">
              <button class="secondary-button" type="button" :disabled="state.busy.value" @click="state.cancelEdit">{{ $t('取消') }}</button>
              <button class="primary-button" type="submit" :disabled="state.busy.value">{{ state.busy.value ? $t('正在保存…') : state.profile.value.syncStatus === 'clean' || state.profile.value.syncStatus === 'pending' ? $t('保存') : $t('重新应用本地修改') }}</button>
            </div>
          </footer>
        </form>

          <ProfileDialogView v-else :profile="state.profile.value" @close="dismiss" @edit="beginEdit" />
        </template>
      </div>
    </section>
  </div>
</template>
