<script setup lang="ts">
import { Ellipsis, FileText } from "@lucide/vue";
import { ref } from "vue";

import type { ResumeDraftSummary } from "../../../../resume/draft/types";
import { useEscapeLayer } from "../composables/use-escape-layer";
import { jobOptionLabel } from "../job-assets/job-repository-labels";
import { draftSubject, useResumeMaintenance, type ResumeChange } from
  "../job-assets/use-resume-maintenance";
import { resumeDraftProgressLabel } from "../resume-workspace/resume-draft-status";
import { resumeHostLabel } from "../resume-workspace/resume-host-label";
import { vRoving } from "../lib/roving-list";
import { translate } from "../i18n/locale";
import ResumeMaintenanceDialog from "./ResumeMaintenanceDialog.vue";

const props = defineProps<{
  drafts: ResumeDraftSummary[];
  currentId: string | undefined;
  generating: boolean;
  /** The sidebar shows one menu at a time. */
  openMenuId: string | undefined;
}>();
const emit = defineEmits<{
  select: [artifactId: string];
  menu: [id: string | undefined];
  changed: [change: ResumeChange];
}>();
const maintenance = useResumeMaintenance((change) => emit("changed", change));
const root = ref<HTMLElement>();
const menuPlace = ref<{ top: string; left: string }>();
const menuId = (draft: ResumeDraftSummary) => `resume:${draft.artifactId}`;

useEscapeLayer(() => Boolean(props.openMenuId?.startsWith("resume:")), () => emit("menu", undefined));

/** The list scrolls and would cut the menu off, so it is placed in the window instead. */
function toggle(event: MouseEvent, draft: ResumeDraftSummary): void {
  const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
  menuPlace.value = { top: `${box.bottom + 2}px`, left: `${Math.max(8, box.right - 142)}px` };
  emit("menu", props.openMenuId === menuId(draft) ? undefined : menuId(draft));
}

function run(action: "rename" | "copy" | "delete", draft: ResumeDraftSummary): void {
  emit("menu", undefined);
  // The menu goes away; a dialog opened from it returns the focus to the resume.
  root.value?.querySelector<HTMLElement>(`[data-resume="${draft.artifactId}"]`)?.focus();
  const subject = draftSubject(draft);
  if (action === "rename") maintenance.openRename(subject);
  else if (action === "copy") void maintenance.copy(subject);
  else void maintenance.openDelete(subject);
}

function tooltip(draft: ResumeDraftSummary): string {
  if (props.generating) return translate("正在生成中，完成或停止后再切换");
  const target = draft.jdTitle && draft.jdTitle !== draft.title
    ? jobOptionLabel({ title: draft.jdTitle, company: draft.jdCompany }) : draft.jdCompany;
  return [resumeHostLabel(draft.title), target].filter(Boolean).join(" · ");
}
</script>

<template>
  <section ref="root" class="sidebar-section resume-draft-section">
    <p class="section-label">{{ $t('本地简历') }}</p>
    <div v-roving="'.resume-draft-item'" class="resume-draft-list" @scroll="openMenuId?.startsWith('resume:') && emit('menu', undefined)">
      <p v-if="drafts.length === 0" class="sidebar-empty">{{ $t('暂无本地简历') }}</p>
      <p v-if="maintenance.error.value && !maintenance.dialog.value" class="sidebar-empty" role="alert">{{ maintenance.error.value }}</p>
      <div v-for="draft in drafts" :key="draft.artifactId" class="resume-draft-item">
        <button
          class="resume-draft-row"
          :class="{ active: draft.artifactId === currentId }"
          :aria-current="draft.artifactId === currentId ? 'true' : undefined"
          type="button"
          :data-resume="draft.artifactId"
          :disabled="generating"
          :title="tooltip(draft)"
          @click="emit('select', draft.artifactId)"
        >
          <FileText :size="14" :stroke-width="1.8" aria-hidden="true" />
          <span>{{ resumeHostLabel(draft.title) }}<small v-if="draft.jdCompany"> · {{ draft.jdCompany }}</small></span>
          <i
            class="resume-draft-state"
            :class="[draft.cloudState, { incomplete: !draft.generationReady && !draft.usable }]"
            :title="
              resumeDraftProgressLabel(draft) || (draft.cloudState === 'synced'
                ? $t('已加入简历库')
                : draft.cloudState === 'local_changes'
                  ? $t('本地草稿有新修改')
                  : $t('本地草稿已自动保存'))
            "
          />
        </button>
        <button
          class="conversation-more"
          type="button"
          :disabled="generating"
          :aria-label="$tf('“{title}”的更多操作', { title: resumeHostLabel(draft.title) })"
          :title="$t('更多简历操作')"
          :aria-expanded="openMenuId === menuId(draft)"
          @click.stop="toggle($event, draft)"
        >
          <Ellipsis :size="15" :stroke-width="1.9" aria-hidden="true" />
        </button>
        <div v-if="openMenuId === menuId(draft)" class="popover resume-draft-menu conversation-menu" :style="menuPlace" @click.stop>
          <button type="button" @click="run('rename', draft)">{{ $t('重命名') }}</button>
          <button type="button" @click="run('copy', draft)">{{ $t('复制一份') }}</button>
          <button class="danger-text" type="button" @click="run('delete', draft)">{{ $t('删除') }}</button>
        </div>
      </div>
    </div>
    <Teleport to="body">
      <ResumeMaintenanceDialog
        v-if="maintenance.dialog.value"
        :key="maintenance.dialog.value.mode"
        v-bind="maintenance.dialog.value"
        :busy="maintenance.busy.value"
        :error="maintenance.error.value"
        @close="maintenance.close"
        @rename="maintenance.rename"
        @delete="maintenance.remove"
        @archive="maintenance.setArchived(maintenance.dialog.value.subject, true)"
      />
    </Teleport>
  </section>
</template>
