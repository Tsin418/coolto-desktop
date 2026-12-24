<script setup lang="ts">
/** Personal details, what the user is looking for and how resumes are written, edited in one place. */
import { onBeforeUnmount, onMounted } from "vue";

import { desktopApi } from "../lib/desktop-api";
import ProfileForm from "../profile/ProfileForm.vue";
import { useProfileForm } from "../profile/use-profile-form";

defineProps<{
  /** Shows a way to the experience library next to the education taken from it. */
  openExperiences?: () => void;
}>();
const state = useProfileForm(desktopApi, { keepUnsaved: true });
const { profile, dirty, busy, blocked, replaced, load, refresh, discard, undo } = state;
let stop: (() => void) | undefined;

onMounted(() => {
  void load();
  stop = desktopApi.data.onChanged(() => { if (!busy.value) void refresh(); });
});
onBeforeUnmount(() => stop?.());
</script>

<template>
  <section class="profile-pane" data-testid="profile-pane">
    <ProfileForm class="profile-page" :data-unsaved="String(dirty)" :api="desktopApi" :state="state" :open-experiences="openExperiences">
      <template #footer>
        <button class="secondary-button" type="button" data-testid="open-fill-pad" :title="$t('把要填的内容放在一个置顶的小窗里，点一下就复制')" @click="desktopApi.fillPad.open()">{{ $t('填表小窗') }}</button>
        <p role="status">
          {{ $t(dirty ? '有修改还没保存' : replaced ? '已保存' : '个人信息只保存在这台电脑上') }}
        </p>
        <button v-if="replaced && !dirty" class="secondary-button" type="button" :disabled="busy" @click="undo">{{ $t('撤销这次修改') }}</button>
        <button v-if="dirty" class="secondary-button" type="button" :disabled="busy" @click="discard">{{ $t('放弃修改') }}</button>
        <button class="primary-button" type="submit" :disabled="busy || !(dirty || blocked)">{{ $t(busy && profile && dirty ? '正在保存…' : '保存') }}</button>
      </template>
    </ProfileForm>
  </section>
</template>
