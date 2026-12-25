<script setup lang="ts">
import { ref, useId } from "vue";

import { desktopErrorMessage } from "../chat/desktop-error-message";
import { announceSaved } from "../lib/announce-saved";
import { desktopApi } from "../lib/desktop-api";

/** A job saved without its address gets one here, so the form can be opened without leaving the panel. */
const props = defineProps<{ jdId: string }>();
const emit = defineEmits<{ saved: [] }>();
const id = useId();
const link = ref("");
const saving = ref(false);
const error = ref("");

async function save(): Promise<void> {
  if (saving.value) return;
  saving.value = true;
  error.value = "";
  try {
    await desktopApi.apply.saveLink({ jdId: props.jdId, link: link.value });
    announceSaved();
    emit("saved");
  } catch (cause) { error.value = desktopErrorMessage(cause); } finally { saving.value = false; }
}
</script>

<template>
  <form class="apply-company" data-testid="apply-link" @submit.prevent="save">
    <label :for="id">{{ $t('这个岗位没有申请页网址。粘贴在这里，或换一种投递方式。') }}</label>
    <div class="apply-row">
      <input :id="id" v-model="link" @input="error = ''" type="text" inputmode="url" maxlength="4096" autocomplete="off" spellcheck="false" placeholder="https://" />
      <button class="secondary-button" type="submit" :disabled="saving || !link.trim()">{{ $t('保存网址') }}</button>
    </div>
    <p v-if="error" class="form-error" role="alert">{{ $t(error) }}</p>
  </form>
</template>
