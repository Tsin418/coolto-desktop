<script setup lang="ts">
import { Copy, ExternalLink, Globe, X } from "@lucide/vue";
import { computed } from "vue";

import type { JobRepositoryJd } from "@desktop/types";
import OpenFillPadButton from "../components/OpenFillPadButton.vue";
import RepositoryActionMenu from "../components/RepositoryActionMenu.vue";
import { translate, translateFormat } from "../i18n/locale";
import { daysLeft } from "./apply-ways";

const props = defineProps<{ job: JobRepositoryJd | undefined }>();
defineEmits<{ close: []; open: []; openOutside: []; copyLink: []; fillPad: [] }>();

const facts = computed(() => [props.job?.company, props.job?.location, props.job?.salary].filter(Boolean).join(" · "));
const deadline = computed(() => {
  const day = props.job?.delivery.deadline;
  if (!day) return undefined;
  const left = daysLeft(day, new Date());
  const text = left < 0 ? translateFormat("{day} 已截止", { day })
    : left === 0 ? translate("今天截止") : translateFormat("{day} 截止，还有 {count} 天", { day, count: left });
  return { text, urgent: left <= 3 };
});
</script>

<template>
  <header class="apply-header">
    <div class="apply-header-title">
      <h2>{{ job?.title ?? $t('去投递') }}</h2>
      <button class="apply-close" type="button" :aria-label="$t('关闭')" :title="$t('关闭')" @click="$emit('close')">
        <X :size="17" aria-hidden="true" />
      </button>
    </div>
    <div class="apply-header-facts">
      <div>
        <p v-if="facts">{{ facts }}</p>
        <p v-if="deadline" class="apply-deadline" :class="{ urgent: deadline.urgent }">{{ deadline.text }}</p>
      </div>
      <OpenFillPadButton v-if="job" @open="$emit('fillPad')" />
      <template v-if="job?.sourceUrl">
        <button class="small-secondary-button icon-label" type="button" @click="$emit('open')">
          <Globe :size="14" aria-hidden="true" />{{ $t('打开岗位页') }}
        </button>
        <RepositoryActionMenu :label="$t('更多打开方式')">
          <button class="icon-label" type="button" @click="$emit('openOutside')">
            <ExternalLink :size="14" aria-hidden="true" />{{ $t('用系统浏览器打开') }}
          </button>
          <button class="icon-label" type="button" @click="$emit('copyLink')">
            <Copy :size="14" aria-hidden="true" />{{ $t('复制岗位链接') }}
          </button>
        </RepositoryActionMenu>
      </template>
    </div>
  </header>
</template>
