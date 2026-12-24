<script setup lang="ts">
import { Pencil } from "@lucide/vue";
import { computed, nextTick, reactive, ref, useTemplateRef } from "vue";

import type { JobRepositoryJd, PostingDelivery } from "@desktop/types";
import { desktopErrorMessage } from "../chat/desktop-error-message";
import DialogSelect from "../components/DialogSelect.vue";
import { translate } from "../i18n/locale";
import { announceSaved } from "../lib/announce-saved";
import { desktopApi } from "../lib/desktop-api";

const props = defineProps<{ job: JobRepositoryJd; emails: readonly string[] }>();
const emit = defineEmits<{ saved: [] }>();

const LABELS: Array<[Exclude<keyof PostingDelivery, "deadline">, string]> = [
  ["email", "投递邮箱"], ["mailSubject", "邮件标题要求"], ["attachmentName", "附件名要求"],
];
const known = computed(() => LABELS.flatMap(([key, label]) => props.job.delivery[key] ? [{ label, value: props.job.delivery[key] }] : []));
const editing = ref(false);
const saving = ref(false);
const error = ref("");
const form = reactive({ email: "", mailSubject: "", attachmentName: "", deadline: "" });

const firstField = useTemplateRef<HTMLInputElement>("firstField");
const editButton = useTemplateRef<HTMLButtonElement>("editButton");

async function edit(): Promise<void> {
  const { delivery } = props.job;
  Object.assign(form, {
    email: delivery.email ?? "", mailSubject: delivery.mailSubject ?? "",
    attachmentName: delivery.attachmentName ?? "", deadline: delivery.deadline ?? "",
  });
  error.value = "";
  editing.value = true;
  await nextTick();
  firstField.value?.focus();
}

/** The button that was pressed is gone, so whoever uses the keyboard would start at the top again. */
async function close(): Promise<void> {
  editing.value = false;
  await nextTick();
  editButton.value?.focus();
}

async function save(): Promise<void> {
  saving.value = true;
  error.value = "";
  try {
    await desktopApi.apply.saveDelivery({
      jdId: props.job.id,
      delivery: {
        email: form.email || null, mailSubject: form.mailSubject.trim() || null,
        attachmentName: form.attachmentName.trim() || null, deadline: form.deadline || null,
      },
    });
    await close();
    announceSaved();
    emit("saved");
  } catch (cause) { error.value = desktopErrorMessage(cause); } finally { saving.value = false; }
}
const emailChoices = computed(() => [
  { value: "", label: translate("不用邮箱投") }, ...props.emails.map((email) => ({ value: email, label: email })),
]);
</script>

<template>
  <section class="apply-section apply-rules" :aria-label="$t('岗位的投递要求')">
    <form v-if="editing" class="apply-fields" data-unsaved="true" :aria-label="$t('岗位的投递要求')" @submit.prevent="save">
      <label class="apply-field"><span>{{ $t('截止日期') }}</span><input ref="firstField" v-model="form.deadline" type="date"></label>
      <div v-if="emails.length" class="apply-field">
        <span>{{ $t('投递邮箱') }}</span>
        <DialogSelect v-model="form.email" :options="emailChoices" :aria-label="$t('投递邮箱')" />
      </div>
      <label class="apply-field"><span>{{ $t('邮件标题要求') }}</span><input v-model="form.mailSubject" maxlength="200" :placeholder="$t('例如：姓名-学校-岗位')"></label>
      <label class="apply-field"><span>{{ $t('附件名要求') }}</span><input v-model="form.attachmentName" maxlength="200" :placeholder="$t('例如：姓名-学校-岗位')"></label>
      <p v-if="error" class="form-error" role="alert">{{ $t(error) }}</p>
      <div class="apply-row">
        <button class="secondary-button" type="button" :disabled="saving" @click="close">{{ $t('取消') }}</button>
        <button class="primary-button" type="submit" :disabled="saving">{{ $t('保存') }}</button>
      </div>
    </form>
    <template v-else>
      <dl v-if="known.length">
        <template v-for="item in known" :key="item.label"><dt>{{ $t(item.label) }}</dt><dd>{{ item.value }}</dd></template>
      </dl>
      <p v-else class="apply-note">{{ $t('没有读到特别的投递要求。') }}</p>
      <button ref="editButton" class="repository-link-action icon-label" type="button" @click="edit">
        <Pencil :size="12" aria-hidden="true" />{{ $t(known.length || job.delivery.deadline ? '修改投递要求' : '补充截止日期等要求') }}
      </button>
    </template>
  </section>
</template>
