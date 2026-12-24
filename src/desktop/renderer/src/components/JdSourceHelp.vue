<script setup lang="ts">
import { Globe, Link2 } from "@lucide/vue";
import { computed } from "vue";

import type { JobPageLink } from "@desktop/types";
import { openPresentedBrowser } from "../browser/open-presented-browser";
import { desktopApi } from "../lib/desktop-api";
import JdBatchChoices from "./JdBatchChoices.vue";

const props = defineProps<{
  /** The link that can be read, when the form holds nothing else. */
  link?: string | undefined;
  reading: boolean;
  notice?: string | undefined;
  failedLink?: string | undefined;
  browserHelps?: boolean;
  /** The jobs to choose from: links on a page, or parts of the text. */
  choices: ReadonlyArray<{ title: string } | JobPageLink>;
  chosen?: number | undefined;
}>();
const emit = defineEmits<{ read: [url: string]; choose: [index: number]; saved: []; opened: [] }>();
async function openInBrowser(url: string): Promise<void> {
  await openPresentedBrowser(desktopApi, { url });
  emit("opened");
}
const links = computed(() => props.choices.filter((choice): choice is JobPageLink => "url" in choice));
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
    <ul v-else-if="choices.length" class="jd-source-choices app-scrollbar" :aria-label="$t('选择岗位')">
      <li v-for="(choice, index) in choices" :key="index">
        <button type="button" :aria-pressed="index === chosen" :disabled="reading" @click="emit('choose', index)">{{ choice.title }}</button>
      </li>
    </ul>
  </div>
</template>
