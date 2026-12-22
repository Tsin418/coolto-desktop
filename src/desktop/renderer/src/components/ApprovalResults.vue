<script setup lang="ts">
import { CircleAlert, CircleCheck } from "@lucide/vue";

import type { ApprovalResultArtifact } from "@desktop/types";
import { desktopErrorMessage } from "../chat/desktop-error-message";
import { translateSentences } from "../i18n/host-sentences";
import { translate } from "../i18n/locale";

/** What the cards accepted at this point of the conversation did. */
defineProps<{ results: ApprovalResultArtifact[] }>();

const text = (result: ApprovalResultArtifact) => translateSentences(
  result.outcome === "failed" ? desktopErrorMessage(result.text) : result.text);
/** Some cards are titled with a question. */
const heading = (result: ApprovalResultArtifact) =>
  `${translate(result.title).replace(/[？?]$/u, "")} · ${translate("没有完成")}`;
</script>

<template>
  <p
    v-for="result in results"
    :key="result.requestId"
    class="approval-result"
    :class="`is-${result.outcome}`"
    role="status"
    data-testid="approval-result"
  >
    <CircleAlert v-if="result.outcome === 'failed'" :size="15" :stroke-width="1.8" aria-hidden="true" />
    <CircleCheck v-else :size="15" :stroke-width="1.8" aria-hidden="true" />
    <span>
      <strong v-if="result.outcome === 'failed'">{{ heading(result) }}</strong>
      {{ text(result) }}
    </span>
  </p>
</template>
