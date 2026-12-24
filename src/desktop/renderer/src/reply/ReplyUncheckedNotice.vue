<script setup lang="ts">
import { TriangleAlert } from "@lucide/vue";
import { computed } from "vue";

import type { DesktopApi } from "@desktop/types";
import { sameCompany } from "../../../../inbox-signals/mail-company.js";
import { foundNoticeTitle } from "../mail/found-notice-text";
import { useMailboxes } from "../mail/use-mailboxes";

/** Mail of the same company that nobody has checked: it may have moved the very interview that is confirmed here. */
const props = defineProps<{ api: DesktopApi; company: string; /** Changed text would be lost on the way there. */ stay: boolean }>();
defineEmits<{ check: [] }>();
const { found } = useMailboxes(props.api, true);
const waiting = computed(() => found.value.find((item) => item.companyName && sameCompany(item.companyName, props.company)));
</script>

<template>
  <p v-if="waiting" class="reply-unchecked" role="status" data-testid="reply-unchecked">
    <TriangleAlert :size="14" aria-hidden="true" />
    <span>{{ $t('邮箱里有这家公司的通知还没核对，回复前先看一眼。') }} {{ foundNoticeTitle(waiting, Date.now()) }}</span>
    <button v-if="!stay" type="button" class="loop-inline-action" data-testid="reply-check" @click="$emit('check')">{{ $t('去核对') }}</button>
  </p>
</template>
