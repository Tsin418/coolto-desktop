<script setup lang="ts">
import { Globe, Link2 } from "@lucide/vue";
import { computed, useTemplateRef } from "vue";

import type { JobPageLink } from "@desktop/types";
import { openPresentedBrowser } from "../browser/open-presented-browser";
import type { ListedPart } from "../job-assets/jd-form";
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
  choices: ReadonlyArray<ListedPart | JobPageLink>;
  chosen?: number | undefined;
  /** The texts of the parts that will not be saved. */
  leftOut: ReadonlySet<string>;
  /** A new job with nothing in it yet: say how to take one over from the user's own browser. */
  tip?: boolean;
}>();
const emit = defineEmits<{ read: [url: string]; choose: [index: number]; toggle: [index: number]; whole: []; saved: []; done: []; opened: []; cancel: [] }>();
async function openInBrowser(url: string): Promise<void> {
  await openPresentedBrowser(desktopApi, { url });
  emit("opened");
}
const links = computed(() => props.choices.filter((choice): choice is JobPageLink => "url" in choice));
const parts = computed(() => props.choices.filter((choice): choice is ListedPart => "text" in choice));
const partChoices = useTemplateRef<{ focus(): void; save(): Promise<void> }>("partChoices");
defineExpose({ focus: () => partChoices.value?.focus(), save: () => partChoices.value?.save() });
</script>

<template>
  <div v-if="link || notice || choices.length" class="jd-source-help">
    <p role="status" :class="{ 'jd-source-empty': !notice }">{{ notice }}</p>
    <div v-if="reading || link || (failedLink && browserHelps)" class="jd-source-actions">
      <button v-if="link" class="secondary-button icon-label" type="button" :disabled="reading" @click="emit('read', link)">
        <Link2 :size="14" aria-hidden="true" />{{ reading ? $t('正在读取…') : failedLink ? $t('再试一次') : $t('读取这个链接') }}
      </button>
      <button v-if="reading" class="secondary-button" type="button" data-testid="cancel-reading" @click="emit('cancel')">{{ $t('取消读取') }}</button>
      <button v-if="failedLink && browserHelps" class="secondary-button icon-label" type="button" @click="openInBrowser(failedLink)">
        <Globe :size="14" aria-hidden="true" />{{ $t('在内置浏览器打开') }}
      </button>
    </div>
    <JdBatchChoices v-if="links.length" :links="links" :reading="reading" @choose="emit('choose', $event)" @saved="emit('saved')" />
    <JdPartChoices v-else-if="parts.length" ref="partChoices" :parts="parts" :chosen="chosen" :left-out="leftOut" :reading="reading"
      @choose="emit('choose', $event)" @toggle="emit('toggle', $event)" @whole="emit('whole')" @saved="emit('saved')" @done="emit('done')" />
  </div>
  <BrowserCopyTip v-else-if="tip" />
</template>
