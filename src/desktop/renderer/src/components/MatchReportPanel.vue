<script setup lang="ts">
import { AlertCircle, BookOpen, CheckCircle, RefreshCw, Send, Sparkles } from "@lucide/vue";

import type { MatchReportArtifactData, MatchDimensionScore } from "../../../../desktop/shared/types";
import { translate } from "../i18n/locale";
import {
  canMatchAgain, displayScore, reportTime, severityLabel, staleReasonText, tierColor, tierLabel,
} from "../job-assets/match-report-labels";

defineProps<{
  data: MatchReportArtifactData;
  /** A run is going on: no new request can be sent. */
  busy?: boolean;
}>();

defineEmits<{
  generate: [];
  rematch: [];
  apply: [];
}>();

function dimensionLabel(key: string): string {
  if (key === "skills") return translate("技能匹配");
  if (key === "experience") return translate("经验匹配");
  if (key === "education") return translate("学历匹配");
  if (key === "overallImpression") return translate("综合印象");
  return key;
}

function severityColor(severity: string): string {
  if (severity === "must_have") return "var(--danger)";
  if (severity === "preferred") return "var(--warning)";
  return "var(--muted)";
}

function scoreBarWidth(dim: MatchDimensionScore): string {
  return `${dim.score}%`;
}

function formatRatio(value: number): string {
  return `${Math.round(value * 100)}%`;
}

function confidenceLabel(confidence: MatchReportArtifactData["scoreConfidence"] | undefined): string {
  if (confidence === "low") return translate("信息不足，置信度较低");
  if (confidence === "medium") return translate("置信度中等");
  return "";
}
</script>

<template>
  <aside class="match-report-panel app-scrollbar">
    <div class="match-panel-header">
      <div class="match-panel-score" :style="{ '--tier-color': tierColor(data.tier) }">
        {{ displayScore(data) }}
      </div>
      <div class="match-panel-meta">
        <span class="match-panel-tier" :style="{ color: tierColor(data.tier) }">
          {{ tierLabel(data.tier) }}
        </span>
        <span v-if="data.expired" class="match-expired-badge">{{ $t('已失效') }}</span>
        <h2 class="match-panel-title">{{ data.jdTitle }}</h2>
        <p v-if="data.jdCompany" class="match-panel-company">{{ data.jdCompany }}</p>
      </div>
    </div>

    <p class="match-score-disclaimer match-panel-disclaimer">
      {{ $t('相对参考，非录用概率') }}
    </p>
    <p
      v-if="data.scoreConfidence === 'low' || data.scoreConfidence === 'medium'"
      class="match-score-confidence"
      :class="{
        'match-score-confidence-low': data.scoreConfidence === 'low',
        'match-score-confidence-medium': data.scoreConfidence === 'medium',
      }"
    >
      {{ confidenceLabel(data.scoreConfidence) }}
    </p>

    <section class="match-panel-section">
      <h3 class="match-panel-section-title">{{ $t('维度得分') }}</h3>
      <ul class="match-dim-list">
        <li v-for="dim in data.dimensions" :key="dim.dimension" class="match-dim-item">
          <div class="match-dim-row">
            <span class="match-dim-name">{{ dimensionLabel(dim.dimension) }}</span>
            <span class="match-dim-weight">{{ $t('权重') }} {{ Math.round(dim.weight * 100) }}%</span>
            <span class="match-dim-score">{{ Math.round(dim.score) }}</span>
          </div>
          <div class="match-dim-bar-bg">
            <div class="match-dim-bar-fill" :style="{ width: scoreBarWidth(dim) }" />
          </div>
          <p class="match-dim-rationale">{{ dim.rationale }}</p>
        </li>
      </ul>
    </section>

    <section v-if="data.highlights.length > 0" class="match-panel-section">
      <h3 class="match-panel-section-title">
        <CheckCircle :size="14" :stroke-width="2" aria-hidden="true" />
        {{ $t('亮点匹配') }} ({{ data.highlights.length }})
      </h3>
      <ul class="match-highlight-full-list">
        <li v-for="h in data.highlights" :key="h.requirementId" class="match-highlight-full-item">
          <p class="match-req-text">{{ h.requirementText }}</p>
          <p class="match-hi-summary">{{ h.summary }}</p>
          <ul v-if="h.evidence.length > 0" class="match-evidence-list">
            <li v-for="ev in h.evidence" :key="ev.revisionId" class="match-evidence-item">
              <BookOpen :size="11" :stroke-width="2" aria-hidden="true" />
              "{{ ev.sourceQuote }}"
            </li>
          </ul>
        </li>
      </ul>
    </section>

    <section v-else class="match-panel-section">
      <p class="match-panel-empty">{{ $t('没有找到能证明岗位要求的经历原文。补充经历后可以重新匹配。') }}</p>
    </section>

    <section v-if="data.gaps.length > 0" class="match-panel-section">
      <h3 class="match-panel-section-title">
        <AlertCircle :size="14" :stroke-width="2" aria-hidden="true" />
        {{ $t('缺口') }} ({{ data.gaps.length }})
      </h3>
      <ul class="match-gap-full-list">
        <li v-for="g in data.gaps" :key="g.requirementId" class="match-gap-full-item">
          <div class="match-gap-header-row">
            <span class="match-gap-sev-badge" :style="{ color: severityColor(g.severity) }">
              {{ severityLabel(g.severity) }}
            </span>
            <span class="match-gap-req-text">{{ g.requirementText }}</span>
          </div>
          <p class="match-gap-explanation">{{ g.explanation }}</p>
          <p class="match-gap-suggestion">{{ $tf('建议：{suggestion}', { suggestion: g.suggestion }) }}</p>
        </li>
      </ul>
    </section>

    <section class="match-panel-section match-panel-trust">
      <ul class="match-trust-list">
        <li>
          <span>{{ $t('覆盖率') }}</span>
          <strong>{{ formatRatio(data.coverageRatio) }}</strong>
        </li>
        <li>
          <span>{{ $t('证据完整度') }}</span>
          <strong>{{ formatRatio(data.evidenceCompleteness) }}</strong>
        </li>
        <li v-if="data.scorerVersion">
          <span>{{ $t('规则版本') }}</span>
          <strong>{{ data.scorerVersion }}</strong>
        </li>
        <li v-if="data.modelId">
          <span>{{ $t('模型') }}</span>
          <strong>{{ data.modelId }}</strong>
        </li>
      </ul>
    </section>

    <footer class="match-panel-footer">
      <span>{{ $t('生成于') }} {{ reportTime(data.generatedAt) }}</span>
      <template v-if="data.expired">
        <span>{{ staleReasonText(data) }}</span>
      </template>
      <button
        v-if="canMatchAgain(data)"
        class="icon-label match-panel-rematch"
        :class="data.expired ? 'primary-button' : 'secondary-button'"
        type="button"
        :disabled="busy"
        @click="$emit('rematch')"
      >
        <RefreshCw :size="14" aria-hidden="true" />{{ $t('重新匹配') }}
      </button>
      <button
        v-if="!data.expired"
        class="primary-button icon-label"
        type="button"
        :disabled="busy"
        @click="$emit('generate')"
      >
        <Sparkles :size="14" aria-hidden="true" />
        {{ $t('基于此报告生成简历') }}
      </button>
      <button v-if="!data.expired" class="secondary-button icon-label" type="button" @click="$emit('apply')">
        <Send :size="14" aria-hidden="true" />{{ $t('去投递') }}
      </button>
    </footer>
  </aside>
</template>
