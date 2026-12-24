<script setup lang="ts">
import { X } from "@lucide/vue";
import { nextTick, onMounted, ref, watch } from "vue";

import type { DesktopApi } from "@desktop/types";
import { isImeComposing } from "../lib/ime-keyboard";
import type { ProfileDialogRequest } from "../profile/open-profile-dialog";
import ProfileForm from "../profile/ProfileForm.vue";
import { useProfileForm } from "../profile/use-profile-form";

/** The same form as the page "个人信息", over whatever the user is doing when something is missing. */
const props = defineProps<{ api: DesktopApi; request?: ProfileDialogRequest | undefined }>();
const emit = defineEmits<{ close: [] }>();
const state = useProfileForm(props.api);
const { dirty, busy, blocked, load } = state;
const dialog = ref<HTMLElement>();
const form = ref<InstanceType<typeof ProfileForm>>();

onMounted(async () => {
  await load();
  await nextTick();
  showRequest();
});
// Asked for again while already open, for example from a second message about contact data.
watch(() => props.request, showRequest);

function showRequest(): void {
  if (props.request?.field) form.value?.focusField(props.request.field);
  else if (props.request?.section) form.value?.showSection(props.request.section);
  else dialog.value?.querySelector<HTMLElement>("[data-profile-initial-focus]")?.focus();
}

function dismiss(): void { emit("close"); }
/** A stray click beside the dialog must not throw away what was typed. */
function dismissFromBackdrop(): void { if (!dirty.value) dismiss(); }
function keydown(event: KeyboardEvent): void {
  if (isImeComposing(event)) return;
  if (event.key === "Escape") {
    event.preventDefault(); dismiss(); return;
  }
  if (event.key !== "Tab" || !dialog.value) return;
  const focusable = [...dialog.value.querySelectorAll<HTMLElement>(
    "button:not(:disabled), input:not(:disabled), [tabindex]:not([tabindex='-1'])",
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
    <section
      ref="dialog" class="dialog-card profile-dialog" role="dialog" aria-modal="true"
      :data-unsaved="String(dirty)" aria-labelledby="profile-dialog-title" tabindex="-1" @keydown="keydown"
    >
      <header class="profile-dialog-header">
        <h2 id="profile-dialog-title">{{ $t('个人信息') }}</h2>
        <button class="icon-button" type="button" data-profile-initial-focus :aria-label="$t('关闭个人信息')" :title="$t('关闭')" @click.stop="dismiss">
          <X :size="17" :stroke-width="1.8" aria-hidden="true" />
        </button>
      </header>
      <ProfileForm ref="form" class="profile-dialog-body" :api="api" :state="state" :contact-required="Boolean(request?.field)" @saved="dismiss">
        <template #footer>
          <button class="secondary-button" type="button" :disabled="busy" @click="dismiss">{{ $t(dirty ? '取消' : '关闭') }}</button>
          <button class="primary-button" type="submit" :disabled="busy || !(dirty || blocked)">{{ $t(busy ? '正在保存…' : '保存') }}</button>
        </template>
      </ProfileForm>
    </section>
  </div>
</template>
