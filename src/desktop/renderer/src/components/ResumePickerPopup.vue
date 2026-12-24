<template>
  <div class="resume-picker-backdrop" @click.self="$emit('close')">
    <div
      ref="dialog"
      class="resume-picker"
      role="dialog"
      aria-modal="true"
      aria-labelledby="resume-picker-title"
      @keydown="focus.keydown"
    >
      <p id="resume-picker-title" class="resume-picker-title" tabindex="-1" data-loop-initial-focus>{{ $t('选择简历') }}</p>
      <div v-if="loading" class="resume-picker-loading">{{ $t('加载中…') }}</div>
      <p v-else-if="entries.length === 0" class="resume-picker-loading">{{ $t('还没有简历。先生成一份，再回来引用。') }}</p>
      <ul v-else class="resume-picker-list" role="listbox">
        <li
          v-for="entry in entries"
          :key="entry.entryId"
          class="resume-picker-item"
          role="option"
          tabindex="0"
          @click="pick(entry)"
          @keydown.enter="pick(entry)"
        >
          <span class="resume-picker-item-title">{{ resumeHostLabel(entry.displayTitle) }}</span>
          <span class="resume-picker-item-meta">{{ targetLabel(entry) }}{{ statusLabel(entry) }}{{ belowStandardReasons(entry.cloud) ? ` · ${$t('还可以完善')}` : '' }}</span>
        </li>
      </ul>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from "vue";
import type { ResumeChatReference } from "@desktop/types";
import type { ResumeLibraryEntry } from "@desktop/types";
import { desktopApi } from "../lib/desktop-api";
import { translate } from "../i18n/locale";
import { jobOptionLabel } from "../job-assets/job-repository-labels";
import { resumeHostLabel } from "../resume-workspace/resume-host-label";
import { belowStandardReasons } from "../resume-workspace/resume-quality-mark";
import { useLoopDialogFocus } from "../agent-tasks/use-loop-dialog-focus";

const emit = defineEmits<{
  select: [reference: ResumeChatReference];
  close: [];
}>();
// Escape closes even with an empty library; focus goes back to the opener.
const focus = useLoopDialogFocus(() => emit("close"));

const entries = ref<ResumeLibraryEntry[]>([]);
const loading = ref(true);

onMounted(async () => {
  try {
    entries.value = (await desktopApi.library.list())
      .filter((entry) => entry.cloud?.status !== "archived");
  } finally {
    loading.value = false;
  }
});

/** Two resumes for the same role differ by the company they were made for. */
function targetLabel({ target, displayTitle }: ResumeLibraryEntry): string {
  if (!target) return "";
  const label = target.title === displayTitle ? target.company : jobOptionLabel(target);
  return label ? `${label} · ` : "";
}

function statusLabel(entry: ResumeLibraryEntry): string {
  const s = entry.syncStatus;
  if (s === "synced") return translate("已保存");
  if (s === "cloud_only") return translate("已保存");
  if (s === "local_only") return translate("本地草稿");
  if (s === "local_changes") return translate("有未保存的修改");
  if (s === "cloud_changes") return translate("已保存版本较新");
  if (s === "conflict") return translate("冲突");
  return "";
}

function pick(entry: ResumeLibraryEntry): void {
  const local = entry.local;
  const cloud = entry.cloud;
  const artifactId = local?.artifactId ?? `cloud:${cloud?.resumeId ?? entry.entryId}`;
  const targetId = local?.artifactId ?? cloud?.resumeId ?? entry.entryId;
  emit("select", {
    artifactId,
    targetType: "resume",
    targetId,
    label: entry.displayTitle,
    source: local ? "local" : "cloud",
    ...(cloud
      ? { resumeId: cloud.resumeId, contentHash: cloud.contentHash }
      : {}),
    ...(!local ? { operationMode: "read_only" as const } : {}),
  });
}
</script>
