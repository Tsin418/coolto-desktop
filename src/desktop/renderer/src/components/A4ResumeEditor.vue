<script setup lang="ts">
import { LockKeyhole, MessageSquareText } from "@lucide/vue";
import { onBeforeUnmount, onMounted, ref, watch } from "vue";

import type {
  ResumeChatReference,
  ResumeDraftDetail,
  ResumeDraftEditInput,
} from "@desktop/types";
import { translate } from "../i18n/locale";
import { isImeComposing } from "../lib/ime-keyboard";
import { renderResume } from "../resume-renderer/render-dom";
import {
  requireResumeTemplate,
  resolveResumeTemplate,
} from "../resume-renderer/template";
import { arrowKeysThroughResume } from "../resume-workspace/resume-arrow-keys";
import { addResumeDragHandle } from "../resume-workspace/resume-drag-source";
import { markChangedText, rememberPlace } from "../resume-workspace/resume-page-redraw";
import { useResumeLineSpacingPreview } from "../resume-workspace/use-resume-line-spacing-preview";
import { useResumeLockPopover } from "../resume-workspace/use-resume-lock-popover";

const props = defineProps<{
  draft: ResumeDraftDetail;
  lineSpacingPercent: number;
  textSizePercent: number;
}>();

const emit = defineEmits<{
  edit: [input: ResumeDraftEditInput];
  autosave: [input: ResumeDraftEditInput];
  lineSpacingMaximum: [value: number];
  textSizeMaximum: [value: number];
}>();

const viewport = ref<HTMLElement>();
const resumeRoot = ref<HTMLElement>();
const scale = ref(1);
const pageSize = ref({ width: 794, height: 1123 });
const { close: closeLocked, leave: leaveLocked, locked, makeLocked, popover, sendLockedToChat } = useResumeLockPopover(
  viewport,
  () => props.draft,
);
let resizeObserver: ResizeObserver | undefined;
let refreshTabStop: (() => void) | undefined;
const lineSpacing = useResumeLineSpacingPreview({
  root: resumeRoot,
  draft: () => props.draft,
  percent: () => props.lineSpacingPercent,
  onMaximum: (value) => emit("lineSpacingMaximum", value),
  textPercent: () => props.textSizePercent,
  onTextMaximum: (value) => emit("textSizeMaximum", value),
});

watch(
  () => props.draft,
  () => void draw(),
  { deep: true },
);

onMounted(() => {
  resizeObserver = new ResizeObserver(updateScale);
  if (viewport.value) resizeObserver.observe(viewport.value);
  if (resumeRoot.value) refreshTabStop = arrowKeysThroughResume(resumeRoot.value);
  void draw();
});

onBeforeUnmount(() => {
  resizeObserver?.disconnect();
});

async function draw(): Promise<void> {
  const root = resumeRoot.value;
  if (!root) return;
  const template =
    resolveResumeTemplate(props.draft.structure) ??
    requireResumeTemplate("resume-standard");
  lineSpacing.setTemplate(template);
  const returnToPlace = rememberPlace(root);
  renderResume(root, props.draft.structure, template);
  decorateEditableFields(root);
  refreshTabStop?.();
  returnToPlace();
  await document.fonts.ready.catch(() => undefined);
  lineSpacing.refreshMaximum();
  updateScale();
}

function updateScale(): void {
  const root = resumeRoot.value;
  const container = viewport.value;
  const frame = root?.querySelector<HTMLElement>(".resume-document-frame");
  if (!frame || !container) return;
  const width = frame.offsetWidth || 794;
  const height =
    frame.querySelector<HTMLElement>(".resume-document-page")?.offsetHeight ??
    1123;
  pageSize.value = { width, height };
  scale.value = Math.min(1, Math.max(0.52, (container.clientWidth - 44) / width));
}

function decorateEditableFields(root: HTMLElement): void {
  const changed = new Set(
    props.draft.pendingChange?.changedBulletIds ?? [],
  );
  root.querySelectorAll<HTMLElement>("[data-bullet-id]").forEach((bullet) => {
    const bulletId = bullet.dataset.bulletId;
    const text = bullet.querySelector<HTMLElement>(
      ".resume-document-bullet-text",
    );
    if (!bulletId || !text) return;
    makeEditable(text, { type: "bullet", bulletId });
    if (changed.has(bulletId)) markChangedText(text);
    const reference: ResumeChatReference = {
      artifactId: props.draft.artifactId,
      targetType: "bullet",
      targetId: bulletId,
      label: text.innerText.trim().slice(0, 64),
    };
    addResumeDragHandle(bullet, reference, "bullet");
  });
  root.querySelectorAll<HTMLElement>("[data-item-id]").forEach((item) => {
    const itemId = item.dataset.itemId;
    if (!itemId) return;
    const primary = item.querySelector<HTMLElement>(
      ".resume-document-entry-primary",
    );
    const sectionType = item.closest<HTMLElement>("[data-section-type]")
      ?.dataset.sectionType;
    if (primary && ["experience", "project"].includes(sectionType ?? "")) {
      const reference: ResumeChatReference = {
        artifactId: props.draft.artifactId,
        targetType: "item",
        targetId: itemId,
        label: primary.innerText.trim().slice(0, 64),
      };
      addResumeDragHandle(item, reference, "item");
    }
    const rawText = item.querySelector<HTMLElement>(
      ".resume-document-richtext:not(.resume-document-bullet-text)",
    );
    if (rawText) makeEditable(rawText, { type: "raw_text", itemId });
  });
  const lockedSelectors = [
    ".resume-document-name",
    ".resume-document-contact > *",
    ".resume-document-section-heading",
    ".resume-document-entry-primary",
    ".resume-document-entry-secondary",
    ".resume-document-entry-side",
  ].join(",");
  root.querySelectorAll<HTMLElement>(lockedSelectors).forEach(makeLocked);
}

function makeEditable(
  element: HTMLElement,
  target: ResumeDraftEditInput["target"],
): void {
  element.contentEditable = props.draft.pendingChange ? "false" : "true";
  element.spellcheck = true;
  element.role = "textbox";
  element.ariaMultiLine = "true";
  element.ariaLabel = translate(target.type === "bullet" ? "简历要点" : "简历正文");
  element.dataset.originalText = element.innerText.trim();
  element.dataset.dirty = "false";
  element.classList.add("resume-editable-text");
  element.addEventListener("input", () => {
    element.dataset.dirty = "true";
    emitChangedText(element, target, false);
  });
  element.addEventListener("blur", () => {
    if (element.dataset.dirty !== "true") return;
    emitChangedText(element, target, true);
    element.dataset.dirty = "false";
  });
  element.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey && !isImeComposing(event)) {
      event.preventDefault();
      element.blur();
    }
  });
}

function emitChangedText(
  element: HTMLElement,
  target: ResumeDraftEditInput["target"],
  createCheckpoint: boolean,
): void {
  const text = element.innerText.trim();
  const input: ResumeDraftEditInput = {
    artifactId: props.draft.artifactId,
    target,
    text,
    createCheckpoint,
  };
  if (createCheckpoint) emit("edit", input);
  else emit("autosave", input);
}

</script>

<template>
  <div ref="viewport" class="resume-editor-viewport app-scrollbar" @scroll="locked = undefined">
    <div
      class="resume-a4-stage"
      :style="{
        width: `${pageSize.width * scale}px`,
        height: `${pageSize.height * scale}px`,
      }"
    >
      <div
        ref="resumeRoot"
        class="resume-a4-root"
        role="group"
        :aria-label="$t('简历内容，用上下方向键逐项移动')"
        :style="{ transform: `scale(${scale})` }"
      />
    </div>

    <div
      v-if="locked"
      ref="popover"
      class="resume-lock-popover"
      :style="{ left: `${locked.left}px`, top: `${locked.top}px` }"
      @keydown.esc.stop.prevent="closeLocked"
      @focusout="leaveLocked"
    >
      <div class="resume-lock-title icon-label">
        <LockKeyhole :size="15" :stroke-width="1.8" aria-hidden="true" />
        <strong>{{ $t('固定资产内容') }}</strong>
      </div>
      <p>
        {{ $t('此内容来自个人资料或经历库。为保证两处一致，不能只在简历中单独修改。') }}
      </p>
      <div class="resume-lock-actions">
        <button type="button" @click="closeLocked">{{ $t('知道了') }}</button>
        <button class="icon-label" type="button" @click="sendLockedToChat">
          <MessageSquareText :size="14" :stroke-width="1.8" aria-hidden="true" />
          {{ $t('在聊天中修改') }}
        </button>
      </div>
    </div>
  </div>
</template>
