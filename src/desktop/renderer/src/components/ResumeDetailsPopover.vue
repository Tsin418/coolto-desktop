<script setup lang="ts">
import type { ResumeDraftDetail } from "@desktop/types";
import { translate } from "../i18n/locale";

defineProps<{ resumeDraft: ResumeDraftDetail }>();

function percent(value: number | null): string {
  return value === null ? translate("暂无") : `${(value * 100).toFixed(1)}%`;
}

function factLabel(value: ResumeDraftDetail["quality"]["factIntegrity"]): string {
  if (value === "passed") return translate("已通过");
  if (value === "failed") return translate("未通过");
  return translate("待重新验证");
}
</script>

<template>
  <div class="resume-details-popover">
    <div class="resume-detail-row">
      <span>{{ $t('页面占比') }}</span>
      <strong>{{ percent(resumeDraft.quality.pageUsageRatio) }}</strong>
      <small>{{ $t('目标 92%') }}</small>
    </div>
    <div v-if="resumeDraft.compileResult.printedUsageRatio !== undefined" class="resume-detail-row">
      <span>{{ $t('调整版面后') }}</span>
      <strong>{{ percent(resumeDraft.compileResult.printedUsageRatio) }}</strong>
      <small>{{ $t('不计入达标') }}</small>
    </div>
    <div class="resume-detail-row">
      <span>{{ $t('最低尾行') }}</span>
      <strong>{{ percent(resumeDraft.quality.minimumBulletTailRatio) }}</strong>
      <small>
        {{ $t('目标') }} ≥ {{ percent(resumeDraft.quality.minimumBulletTailTargetRatio) }}
      </small>
    </div>
    <div class="resume-detail-row">
      <span>{{ $t('事实完整性') }}</span>
      <strong>{{ factLabel(resumeDraft.quality.factIntegrity) }}</strong>
    </div>
    <div class="resume-detail-row">
      <span>{{ $t('JD 覆盖') }}</span>
      <strong v-if="resumeDraft.quality.jdCoverage">
        {{ resumeDraft.quality.jdCoverage.covered }}/{{ resumeDraft.quality.jdCoverage.total }}
      </strong>
      <strong v-else>{{ $t('未关联 JD') }}</strong>
    </div>
  </div>
</template>
