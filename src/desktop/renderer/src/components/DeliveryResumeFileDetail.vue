<script setup lang="ts">
import { ArrowLeft, FileText, Pencil, Send, Star, Trash2 } from "@lucide/vue";
import { nextTick, ref } from "vue";

import type { DeliveryResumeFile } from "@desktop/types";
import { MAX_DELIVERY_RESUME_NOTE_CHARS } from "../../../../delivery-resume-files/limits";
import { fileSize } from "../attachments/attachment-formatters";
import { useEscapeLayer } from "../composables/use-escape-layer";
import OriginalFileCopy from "./OriginalFileCopy.vue";
import OriginalResumePreview from "./OriginalResumePreview.vue";
import RepositoryActionMenu from "./RepositoryActionMenu.vue";

const props = defineProps<{ file: DeliveryResumeFile; busy?: boolean }>();
const emit = defineEmits<{
  back: [];
  use: [];
  rename: [title: string, note: string];
  delete: [];
}>();
const renaming = ref(false);
const title = ref(props.file.title);
const note = ref(props.file.note ?? "");
const titleInput = ref<HTMLInputElement>();

async function startRename(): Promise<void> {
  title.value = props.file.title;
  note.value = props.file.note ?? "";
  renaming.value = true;
  await nextTick();
  titleInput.value?.select();
}

function saveRename(): void {
  const value = title.value.trim();
  if (!value) return;
  emit("rename", value, note.value.trim());
  renaming.value = false;
}

const deleting = ref(false);
useEscapeLayer(() => deleting.value, () => { deleting.value = false; }, { dialog: true });

function confirmDelete(): void {
  deleting.value = false;
  emit("delete");
}
</script>

<template>
  <article class="repository-detail delivery-resume-file-detail">
    <header class="repository-detail-header">
      <button class="repository-detail-back" type="button" @click="$emit('back')">
        <ArrowLeft :size="16" aria-hidden="true" />{{ $t('返回简历列表') }}
      </button>
      <div class="repository-detail-title">
        <div>
          <form v-if="renaming" class="delivery-resume-rename" @submit.prevent="saveRename">
            <input ref="titleInput" v-model="title" maxlength="240" :aria-label="$t('投递文件名称')" />
            <input
              v-model="note"
              :maxlength="MAX_DELIVERY_RESUME_NOTE_CHARS"
              :aria-label="$t('备注')"
              :placeholder="$t('备注，例如：产品方向、英文版')"
            />
            <button type="submit" :disabled="busy">{{ $t('保存') }}</button>
            <button type="button" @click="renaming = false">{{ $t('取消') }}</button>
          </form>
          <template v-else>
            <h2>{{ file.title }}</h2>
            <p v-if="file.note" class="delivery-resume-note">{{ file.note }}</p>
            <p>{{ $t('用户源文件 · 仅本机') }}</p>
          </template>
        </div>
        <span class="delivery-resume-source-badge">
          <Star :size="12" fill="currentColor" aria-hidden="true" />
          {{ file.slot ? $tf('原始简历 {slot}', { slot: file.slot }) : $t('历史原始简历') }}
        </span>
      </div>
      <div class="repository-detail-actions">
        <button class="primary-button icon-label" type="button" :disabled="busy" @click="$emit('use')">
          <Send :size="14" aria-hidden="true" />{{ $t('用于投递') }}
        </button>
        <span v-if="file.preferred" class="delivery-resume-preferred">
          <Star :size="13" fill="currentColor" aria-hidden="true" />{{ $t('当前首选') }}
        </span>
        <RepositoryActionMenu :label="$t('更多投递文件操作')">
          <button class="icon-label" type="button" :disabled="busy" @click="startRename">
            <Pencil :size="13" aria-hidden="true" />{{ $t('修改名称和备注') }}
          </button>
          <button class="danger icon-label" type="button" :disabled="busy" @click="deleting = true">
            <Trash2 :size="13" aria-hidden="true" />{{ $t('删除本机文件') }}
          </button>
        </RepositoryActionMenu>
      </div>
    </header>
    <div class="repository-detail-scroll app-scrollbar">
      <div class="delivery-resume-rule">
        <FileText :size="17" aria-hidden="true" />
        <p>
          <strong>{{ $t('可用于任何岗位') }}</strong>
          <span>{{ $t('不会判断相关性，也不会参与任何简历生成、修改或复用。') }}</span>
        </p>
      </div>
      <OriginalResumePreview :file="file" />
      <section class="repository-section delivery-resume-metadata">
        <h3>{{ $t('本地文件') }}</h3>
        <dl>
          <div><dt>{{ $t('原文件名') }}</dt><dd>{{ file.originalFilename }}</dd></div>
          <div><dt>{{ $t('格式与大小') }}</dt><dd>{{ file.type.toUpperCase() }} · {{ fileSize(file.sizeBytes) }}</dd></div>
        </dl>
        <OriginalFileCopy kind="delivery_resume" :id="file.id" />
      </section>
    </div>
    <Teleport to="body">
      <div v-if="deleting" class="dialog-backdrop" @mousedown.self="deleting = false">
        <section class="dialog-card" role="dialog" aria-modal="true" aria-labelledby="delivery-file-delete-title">
          <h2 id="delivery-file-delete-title">{{ $t('删除这份原始简历？') }}</h2>
          <p>{{ $tf('“{title}”会从这台电脑上的简历资产里删除，不能恢复。其他简历和投递记录不受影响。', { title: file.title }) }}</p>
          <div class="dialog-actions">
            <button class="secondary-button" type="button" autofocus @click="deleting = false">{{ $t('取消') }}</button>
            <button class="primary-button danger" type="button" @click="confirmDelete">{{ $t('删除本机文件') }}</button>
          </div>
        </section>
      </div>
    </Teleport>
  </article>
</template>
