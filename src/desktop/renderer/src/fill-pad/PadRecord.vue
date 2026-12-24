<script setup lang="ts">
import { Check } from "@lucide/vue";
import { computed, nextTick, ref, useId, useTemplateRef, watch } from "vue";

import type { FillPadView, FillPadWindowApi } from "../../../shared/types/fill-pad";
import { firstClick } from "../apply/first-click";
import { joinSentences, translate, translateFormat } from "../i18n/locale";
import { shortDate } from "../job-assets/job-repository-labels";
import type { FillPad } from "./use-fill-pad";

/** "I have applied", with the same questions as the apply panel, and taking it back. */
const props = defineProps<{ view: FillPadView; api: FillPadWindowApi; pad: FillPad }>();
const { attempt, load, say } = props.pad;
const busy = ref(false);
const repeated = ref<string>();
const company = ref<string>();
const companyId = useId();
const job = computed(() => props.view.job);
watch(() => job.value?.jdId, () => { repeated.value = undefined; company.value = undefined; });
/** What is asked takes the place of the button that was pressed, and the keyboard goes with it. */
const asked = useTemplateRef<HTMLElement>("asked");
watch([repeated, () => company.value === undefined], async () => {
  await nextTick();
  asked.value?.focus();
});
/** A button that was pressed is gone or was switched off meanwhile; without this the keyboard would start over. */
async function keepPlace(): Promise<void> {
  await nextTick();
  if (document.activeElement === document.body) asked.value?.focus();
}

async function record(again: boolean): Promise<void> {
  const current = job.value;
  if (!current || busy.value) return;
  busy.value = true;
  const named = company.value?.trim();
  const result = await attempt(() => props.api.record({ jdId: current.jdId, again, ...(named ? { company: named } : {}) }));
  busy.value = false;
  if (result?.status === "company") company.value = "";
  else if (result?.status === "repeated") {
    repeated.value = joinSentences(result.date ? translateFormat("{date} 已经记录过一次投递。", { date: shortDate(result.date) })
      : translate("同一份简历已经投过这个岗位。"), translate("仍要再记一次吗？"));
  } else if (result) {
    repeated.value = undefined;
    company.value = undefined;
    say(translate("已记录投递"));
    await load();
  }
  await keepPlace();
}

async function undo(): Promise<void> {
  if (busy.value) return;
  busy.value = true;
  const done = await attempt(async () => { await props.api.undo(); return true; });
  busy.value = false;
  if (done) say(translate("已撤销"));
  await (done ? load() : undefined);
  await keepPlace();
}
</script>

<template>
  <footer v-if="view.recorded || job" class="pad-footer">
    <p v-if="view.recorded" class="pad-recorded" data-testid="pad-recorded">
      <span>{{ $tf(view.recorded.undone ? '已撤销记录：{name}' : '已记录投递：{name}', { name: view.recorded.name }) }}</span>
      <button v-if="!view.recorded.undone" type="button" class="small-secondary-button" :disabled="busy" @click="undo">{{ $t('撤销') }}</button>
    </p>
    <template v-if="job">
      <form v-if="company !== undefined && !repeated" class="pad-company" @submit.prevent="record(false)">
        <label :for="companyId">{{ $t('这个岗位没写公司名，填上就能记录。') }}</label>
        <input :id="companyId" ref="asked" v-model="company" maxlength="300" required autocomplete="off" :placeholder="$t('公司名')">
        <div class="pad-actions">
          <button class="secondary-button" type="button" @click="company = undefined">{{ $t('取消') }}</button>
          <button class="primary-button" type="submit" :disabled="busy || !company.trim()">{{ $t('记录投递') }}</button>
        </div>
      </form>
      <template v-else-if="repeated">
        <p class="pad-note" role="alert">{{ repeated }}</p>
        <div class="pad-actions">
          <button ref="asked" class="secondary-button" type="button" @click="repeated = undefined">{{ $t('取消') }}</button>
          <button class="primary-button" type="button" :disabled="busy" @click="record(true)">{{ $t('再记一次') }}</button>
        </div>
      </template>
      <template v-else>
        <p v-if="job.applications && (view.recorded?.jdId !== job.jdId || view.recorded.undone)" class="pad-note">{{ $t('这个岗位已经记录过投递。') }}</p>
        <button ref="asked" :class="job.applications ? 'secondary-button' : 'primary-button'" class="icon-label pad-applied" type="button"
          data-testid="pad-applied" :disabled="busy" @click="firstClick($event, () => record(false))">
          <Check :size="15" aria-hidden="true" />{{ $t('我投了') }}
        </button>
      </template>
    </template>
  </footer>
</template>
