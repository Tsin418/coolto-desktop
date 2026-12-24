<script setup lang="ts">
import { onMounted, ref } from "vue";
import type { DesktopApi, ExperienceSummary } from "@desktop/types";
import { translate } from "../i18n/locale";

const props = defineProps<{ api: DesktopApi; openExperiences?: (() => void) | undefined }>();
const items = ref<ExperienceSummary[]>();

// The experience library is the one place for them; the form only shows what forms are filled in with.
onMounted(async () => {
  items.value = (await props.api.experiences.search({ category: "education", status: "active", limit: 20 })
    .catch(() => undefined))?.items;
});

function name(item: ExperienceSummary): string {
  return [...new Set([item.organization, item.title, item.role])].filter(Boolean).join(" · ");
}
function period({ startDate, endDate }: ExperienceSummary): string {
  return [startDate, endDate === "present" ? translate("至今") : endDate].filter(Boolean).join(" – ");
}
</script>

<template>
  <div class="profile-education">
    <h4>{{ $t('教育经历') }}</h4>
    <ul v-if="items?.length">
      <li v-for="item in items" :key="item.id"><span>{{ name(item) }}</span><small>{{ period(item) }}</small></li>
    </ul>
    <p class="profile-field-hint">
      {{ $t(items?.length ? '来自你的经历，填表和写简历都会用到。要修改请到「经历」。' : '还没有教育经历。上传简历会自动带出来，也可以在「经历」里添加。') }}
      <button v-if="openExperiences" class="profile-link" type="button" @click="openExperiences">{{ $t('打开经历') }}</button>
    </p>
  </div>
</template>
