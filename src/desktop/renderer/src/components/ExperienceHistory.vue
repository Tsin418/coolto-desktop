<script setup lang="ts">
import { History } from "@lucide/vue";
import { computed } from "vue";

import type { ExperienceDetail, ExperienceRevision } from "@desktop/types";
import { MAX_OLD_REVISIONS, restoreDisabledReason } from "../../../../experience/history-model";
import { useExperienceHistory } from "../experiences/use-experience-history";
import ExperienceRevisionItem from "./ExperienceRevisionItem.vue";
import { translate } from "../i18n/locale";

const props = defineProps<{ experience: ExperienceDetail; busy?: boolean }>();
const emit = defineEmits<{ restore: [revision: ExperienceRevision] }>();
const history = useExperienceHistory(() => props.experience);
const onlyCurrent = computed(() => !history.error.value && history.items.value.length <= 1);

function disabledReason(revision: ExperienceRevision): string | undefined {
  if (props.busy) return translate("正在处理");
  const reason = restoreDisabledReason(props.experience, revision);
  return reason ? translate(reason) : undefined;
}
</script>

<template>
  <section class="experience-detail-section experience-history">
    <header class="experience-history-heading">
      <div>
        <History :size="15" :stroke-width="1.8" aria-hidden="true" />
        <h3>{{ $t('版本记录') }}</h3>
      </div>
      <button
        type="button"
        :aria-expanded="history.open.value"
        @click="history.toggle"
      >
        {{ history.open.value ? $t('收起记录') : $t('查看版本记录') }}
      </button>
    </header>

    <div v-if="history.open.value" class="experience-history-list">
      <div v-if="history.loading.value" class="experience-history-state">
        {{ $t('正在读取版本记录…') }}
      </div>
      <template v-else>
        <p v-if="history.error.value" class="experience-history-error" role="status">
          {{ history.error.value }}
          <button type="button" @click="history.load(false)">{{ $t('重试') }}</button>
        </p>
        <ExperienceRevisionItem
          v-for="revision in history.items.value"
          :key="revision.id"
          :revision="revision"
          :current="revision.id === experience.currentRevisionId"
          :current-content="experience.currentRevision?.content ?? ''"
          :restore-disabled="disabledReason(revision)"
          @restore="emit('restore', $event)"
        />
        <p v-if="onlyCurrent" class="experience-history-state">
          {{ $tf('正文改过之后，旧版本会列在这里，每条经历保留最近 {count} 个。', { count: MAX_OLD_REVISIONS }) }}
        </p>
        <button
          v-if="history.nextCursor.value"
          class="experience-history-more"
          type="button"
          :disabled="history.loadingMore.value"
          @click="history.load(true)"
        >
          {{ history.loadingMore.value ? $t('正在加载…') : $t('加载更早版本') }}
        </button>
      </template>
    </div>
  </section>
</template>
