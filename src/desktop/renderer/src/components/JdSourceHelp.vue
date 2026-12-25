<script setup lang="ts">
import { Globe, Link2 } from "@lucide/vue";
import { computed } from "vue";

import type { JobPageLink } from "@desktop/types";
import type { PostingPart } from "../../../../jd/several-postings";
import { openPresentedBrowser } from "../browser/open-presented-browser";
import { desktopApi } from "../lib/desktop-api";
import BrowserCopyTip from "../paste-job/BrowserCopyTip.vue";
import JdBatchChoices from "./JdBatchChoices.vue";
import JdPartChoices from "./JdPartChoices.vue";

const props = defineProps<{
  /** The link that can be read, when the form holds nothing else. */
  link?: string | undefined;
  reading: boolean;
  notice?: string | undefined;
  failedLink?: string | undefined;
  browserHelps?: boolean;
  /** The jobs to choose from: links on a page, or parts of the text. */
  choices: ReadonlyArray<PostingPart | JobPageLink>;
  chosen?: number | undefined;
  /** A new job with nothing in it yet: say how to take one over from the user's own browser. */
  tip?: boolean;
}>();
const emit = defineEmits<{ read: [url: string]; choose: [index: number]; drop: [index: number]; saved: []; done: []; opened: [] }>();
async function openInBrowser(url: string): Promise<void> {
  await openPresentedBrowser(desktopApi, { url });
  emit("opened");
}
const links = computed(() => props.choices.filter((choice): choice is JobPageLink => "url" in choice));
const parts = computed(() => props.choices.filter((choice): choice is PostingPart => "text" in choice));
</script>

<template>
  <div v-if="link || notice || choices.length" class="jd-source-help">
    <p role="status" :class="{ 'jd-source-empty': !notice }">{{ notice }}</p>
    <div v-if="link || (failedLink && browserHelps)" class="jd-source-actions">
      <button v-if="link" class="secondary-button icon-label" type="button" :disabled="reading" @click="emit('read', link)">
        <Link2 :size="14" aria-hidden="true" />{{ reading ? $t('正在读取…') : failedLink ? $t('再试一次') : $t('读取这个链接') }}
      </button>
      <button v-if="failedLink && browserHelps" class="secondary-button icon-label" type="button" @click="openInBrowser(failedLink)">
        <Globe :size="14" aria-hidden="true" />{{ $t('在内置浏览器打开') }}
      </button>
    </div>
    <JdBatchChoices v-if="links.length" :links="links" :reading="reading" @choose="emit('choose', $event)" @saved="emit('saved')" />
    <JdPartChoices v-else-if="parts.length" :parts="parts" :chosen="chosen" :reading="reading"
      @choose="emit('choose', $event)" @drop="emit('drop', $event)" @saved="emit('saved')" @done="emit('done')" />
  </div>
  <BrowserCopyTip v-else-if="tip" />
</template>
