<script setup lang="ts">
import { X } from "@lucide/vue";
import { computed, nextTick, onMounted, ref, watch } from "vue";
import type { DesktopApi } from "@desktop/types";
import type { DialogSelectOption } from "./dialog-select-types";
import DialogSelect from "./DialogSelect.vue";
import PreferenceRow from "./PreferenceRow.vue";
import PreferenceSuggestionCard from "./PreferenceSuggestionCard.vue";
import { preferenceChoices } from "../../../../preference/key-registry";
import type { PreferenceKeyV1 } from "../../../../preference/types";
import {
  keyText,
  PREFERENCE_FORM_KEYS,
  preferenceDraftForKey,
  preferenceFormErrors,
  valueText,
  type PreferenceFormErrors,
} from "../preference/preference-form";
import { usePreferenceDialog } from "../preference/use-preference-dialog";
import { isImeComposing } from "../lib/ime-keyboard";

const props = defineProps<{ api: DesktopApi }>();
const emit = defineEmits<{ close: [] }>();
const state = usePreferenceDialog(props.api);
const dialog = ref<HTMLElement>();
const errors = ref<PreferenceFormErrors>({});
type PreferenceDialogPhase = "list" | "form" | "proposal";
const phase = computed<PreferenceDialogPhase>(() => state.proposal.value
  ? "proposal" : state.draft.value ? "form" : "list");

onMounted(() => { void state.load().then(() => nextTick(focusPhase)); });
watch([phase, state.items, state.busy], () => { void nextTick(focusPhase); });

const keyOptions = computed<DialogSelectOption[]>(() =>
  PREFERENCE_FORM_KEYS.map((key) => ({ value: key, label: keyText(key) })));
/** Rules with fixed values are chosen; the others take the user's own words. */
const valueOptions = computed<DialogSelectOption[] | undefined>(() => state.draft.value &&
  preferenceChoices(state.draft.value.key)?.map((value) => ({ value, label: valueText(value) })));
const valueExample = computed(() => state.draft.value?.key === "resume.avoid_terms"
  ? "例如：赋能，抓手" : "例如：上海，杭州（写在前面的优先）");

function setKey(key: string): void {
  if (!state.draft.value) return;
  state.draft.value = preferenceDraftForKey(state.draft.value, key as PreferenceKeyV1);
  errors.value = {};
}
function setValue(value: string): void {
  if (!state.draft.value) return;
  state.draft.value = { ...state.draft.value, value };
  delete errors.value.value;
}
function review(): void {
  if (!state.draft.value) return;
  errors.value = preferenceFormErrors(state.draft.value);
  if (Object.keys(errors.value).length) { void nextTick(focusFirstInvalid); return; }
  void state.prepare();
}
function dismiss(): void { emit("close"); }
/** Escape goes one step back, so that it never throws away more than it says. */
function stepBack(): void {
  if (state.busy.value) return;
  if (state.proposal.value) state.backToEdit();
  else if (state.draft.value) state.cancelEdit();
  else dismiss();
}
/** A stray click beside the dialog must not throw away what was typed. */
function dismissFromBackdrop(): void { if (phase.value === "list") dismiss(); }
function focusPhase(): void {
  const selector = phase.value === "proposal"
    ? "[data-preference-proposal-focus]"
    : phase.value === "form" ? "[data-preference-form-focus]" : "[data-preference-list-focus]";
  focusFirst(selector);
}
function focusFirstInvalid(): void { focusFirst("[aria-invalid='true']"); }
function focusFirst(selector: string): void {
  [...dialog.value?.querySelectorAll<HTMLElement>(selector) ?? []][0]?.focus();
}
const VALUE_ERROR_ID = "preference-field-error-value";
const deleting = computed(() => state.proposal.value?.action === "delete");
function keydown(event: KeyboardEvent): void {
  if (isImeComposing(event)) return;
  if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); stepBack(); return; }
  if (event.key !== "Tab" || !dialog.value) return;
  const focusable = [...dialog.value.querySelectorAll<HTMLElement>(
    "button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex='-1'])",
  )].filter((element) => !element.hidden && element.getAttribute("aria-hidden") !== "true");
  const first = focusable[0]; const last = focusable.at(-1);
  if (!first || !last) return;
  const active = document.activeElement;
  if (!active || !dialog.value.contains(active)) {
    event.preventDefault();
    event.stopPropagation();
    (event.shiftKey ? last : first).focus();
    return;
  }
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault(); event.stopPropagation(); last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault(); event.stopPropagation(); first.focus();
  }
}
</script>

<template>
  <div class="dialog-backdrop preference-dialog-backdrop" @mousedown.self="dismissFromBackdrop">
    <section ref="dialog" class="dialog-card preference-dialog" role="dialog" aria-modal="true" :data-unsaved="String(phase !== 'list')" aria-labelledby="preference-dialog-title" aria-describedby="preference-dialog-description" tabindex="-1" @keydown="keydown">
      <header class="preference-dialog-header">
        <div>
          <h2 id="preference-dialog-title">{{ $t('偏好') }}</h2>
          <p id="preference-dialog-description">{{ $t('写简历和找岗位的长期习惯。助手之后都会照做，你当次说的话优先。') }}</p>
        </div>
        <button class="icon-button" type="button" :aria-label="$t('关闭偏好')" :title="$t('关闭偏好')" @click="dismiss"><X :size="17" :stroke-width="1.8" aria-hidden="true" /></button>
      </header>
      <p v-if="state.error.value" class="preference-error" role="alert" aria-live="assertive">{{ $t(state.error.value) }}</p>
      <p v-if="state.notice.value" class="preference-notice" role="status" aria-live="polite">{{ $t(state.notice.value) }}</p>
      <p v-if="state.busy.value && !state.loaded.value" class="preference-loading" role="status">{{ $t('正在加载已确认偏好…') }}</p>

      <section v-else-if="state.proposal.value" class="preference-proposal" aria-live="polite">
        <h3>{{ $t('确认偏好变更') }}</h3>
        <p v-if="!deleting">{{ $t('确认后保存在这台电脑上。') }}</p>
        <dl>
          <div><dt>{{ $t('规则') }}</dt><dd>{{ keyText((state.proposal.value.next ?? state.proposal.value.current)!.key) }}</dd></div>
          <div v-if="state.proposal.value.current"><dt>{{ $t('当前值') }}</dt><dd>{{ valueText(state.proposal.value.current.value) }}</dd></div>
          <div><dt>{{ $t('新值') }}</dt><dd>{{ state.outcome.value }}</dd></div>
        </dl>
        <p class="preference-impact">{{ $t('只影响未来任务；历史简历、投递记录和对话不变。') }}</p>
        <div class="dialog-actions">
          <button v-if="state.draft.value" class="secondary-button" type="button" data-preference-proposal-focus :disabled="state.busy.value" @click="state.backToEdit">{{ $t('返回修改') }}</button>
          <button v-else class="secondary-button" type="button" data-preference-proposal-focus :disabled="state.busy.value" @click="state.cancelEdit">{{ $t('取消') }}</button>
          <button class="primary-button" :class="{ danger: deleting }" type="button" :disabled="state.busy.value" @click="state.confirm">{{ state.busy.value ? $t('正在保存…') : deleting ? $t('删除') : $t('确认并保存') }}</button>
        </div>
      </section>

      <form v-else-if="state.draft.value" class="preference-form" @submit.prevent="review">
        <h3 v-if="state.editingId.value">{{ keyText(state.draft.value.key) }}</h3>
        <label v-else>
          <span>{{ $t('规则') }}</span>
          <DialogSelect data-preference-form-focus :model-value="state.draft.value.key" :options="keyOptions" @update:model-value="setKey" />
        </label>
        <label>
          <span>{{ $t('内容') }}</span>
          <DialogSelect
            v-if="valueOptions"
            :data-preference-form-focus="state.editingId.value ? '' : undefined"
            :model-value="state.draft.value.value"
            :options="valueOptions"
            @update:model-value="setValue"
          />
          <input
            v-else
            :data-preference-form-focus="state.editingId.value ? '' : undefined"
            :value="state.draft.value.value"
            :placeholder="$t(valueExample)"
            :aria-invalid="Boolean(errors.value)"
            :aria-describedby="errors.value ? VALUE_ERROR_ID : undefined"
            @input="setValue(($event.target as HTMLInputElement).value)"
          >
          <small v-if="errors.value" :id="VALUE_ERROR_ID" role="alert" aria-live="assertive">{{ $t(errors.value) }}</small>
          <small v-else-if="!valueOptions" class="preference-form-hint">{{ $t('多个内容用逗号隔开。') }}</small>
        </label>
        <div class="dialog-actions">
          <button class="secondary-button" type="button" :disabled="state.busy.value" @click="state.cancelEdit">{{ $t('取消') }}</button>
          <button class="primary-button" type="submit" :disabled="state.busy.value">{{ $t('查看变更并确认') }}</button>
        </div>
      </form>

      <template v-else>
        <div class="preference-dialog-body">
          <section class="preference-list-section">
            <div class="preference-section-heading">
              <h3>{{ $t('已确认的长期偏好') }}</h3>
              <button class="primary-button" type="button" data-preference-list-focus @click="state.beginCreate">{{ $t('新增偏好') }}</button>
            </div>
            <p v-if="!state.items.value.length" class="preference-empty">{{ $t('还没有已确认的长期偏好') }}</p>
            <PreferenceRow
              v-for="item in state.items.value"
              :key="item.id"
              :item="item"
              :busy="state.busy.value"
              @edit="state.beginEdit(item)"
              @action="state.prepareAction(item.id, $event)"
            />
          </section>
          <section class="preference-suggestions">
            <div class="preference-section-heading">
              <div><h3>{{ $t('行为建议') }}</h3><p>{{ $t('根据你最近 30 天的投递整理，保存前不会使用。') }}</p></div>
              <button v-if="!state.suggestions.value.length" class="small-secondary-button" type="button" :disabled="state.busy.value" @click="state.clearSuppressed">{{ $t('重新显示忽略过的建议') }}</button>
            </div>
            <p v-if="!state.suggestions.value.length" class="preference-muted">{{ $t('现在没有新的建议。') }}</p>
            <PreferenceSuggestionCard
              v-for="suggestion in state.suggestions.value"
              :key="suggestion.id"
              :suggestion="suggestion"
              :busy="state.busy.value"
              @save="state.saveSuggestion"
              @reject="state.rejectSuggestion"
            />
          </section>
        </div>
        <div class="dialog-actions"><button class="primary-button" type="button" @click="dismiss">{{ $t('关闭') }}</button></div>
      </template>
    </section>
  </div>
</template>
