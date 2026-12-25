<script setup lang="ts">
/** Several pasted links: what was read from each, and which of them to keep. */
import { Globe, Link2 } from "@lucide/vue";
import { watch } from "vue";

import { MAX_PASTED_LINKS } from "../../../../jd/page/link-list";
import { openPresentedBrowser } from "../browser/open-presented-browser";
import { useJdLinks, type LinkRow } from "../job-assets/use-jd-links";
import { OPENING_IN_BACKGROUND } from "../job-assets/use-job-page-opening";
import { desktopApi } from "../lib/desktop-api";

/** `pastes`: how often something was pasted. Pasted links are read at once, typed ones when asked. */
const props = defineProps<{ links: readonly string[]; pastes?: number }>();
const emit = defineEmits<{ saved: [] }>();
const { rows, chosen, waiting, unticked, reading, saving, result, opening, read, cancel, toggle, save } = useJdLinks(() => props.links, () => emit("saved"));
let seen = 0;
watch(() => props.links.join("\n"), () => {
  if ((props.pastes ?? 0) <= seen) return;
  seen = props.pastes ?? 0;
  void read(true);
}, { immediate: true });

const nameOf = (row: LinkRow) => row.state === "unread" || !row.page?.title ? row.url
  : [row.page.title, row.page.company, row.page.location].filter(Boolean).join(" · ");
const STATES: Partial<Record<LinkRow["state"], string>> = { reading: "正在读取…", known: "之前存过", saved: "已保存" };
</script>

<template>
  <div class="jd-batch" data-testid="jd-links">
    <p role="status">{{ $tf('{count} 个链接', { count: links.length }) }}<template v-if="links.length > MAX_PASTED_LINKS">
      · {{ $tf('一次读前 {count} 个，其余的再粘一次', { count: MAX_PASTED_LINKS }) }}</template></p>
    <ul class="jd-source-choices app-scrollbar" :aria-label="$t('选择岗位')">
      <li v-for="row in rows" :key="row.url" class="jd-batch-row">
        <input type="checkbox" :checked="row.state === 'read' && !unticked.has(row.url)" :disabled="saving || row.state !== 'read'"
          :aria-label="$tf('选中“{title}”', { title: nameOf(row) })" @change="toggle(row.url)" />
        <span class="jd-link-text" :title="row.url">{{ nameOf(row) }}<small v-if="row.reason">{{ row.reason }}</small>
          <small v-else-if="row.page?.companyFrom">{{ $t('公司是按你之前存的岗位填的，请核对。') }}</small></span>
        <span v-if="row.state === 'reading' && opening.has(row.url)" class="jd-batch-state">{{ $t('后台打开中…') }}</span>
        <span v-else-if="STATES[row.state]" class="jd-batch-state">{{ $t(STATES[row.state]!) }}</span>
        <span v-else-if="row.reason" class="jd-batch-state failed">{{ row.state === 'unread' ? $t('没读成') : $t('没有存上') }}</span>
        <button v-if="row.state === 'unread'" class="secondary-button icon-label jd-link-open" type="button" data-testid="open-link"
          :aria-label="$tf('在内置浏览器打开 {url}', { url: row.url })" @click="openPresentedBrowser(desktopApi, { url: row.url })">
          <Globe :size="14" aria-hidden="true" />{{ $t('在内置浏览器打开') }}
        </button>
      </li>
    </ul>
    <p v-if="reading && opening.size" class="jd-page-note" role="status">{{ $t(OPENING_IN_BACKGROUND) }}</p>
    <div class="jd-batch-actions">
      <button v-if="reading" class="secondary-button" type="button" data-testid="cancel-links" @click="cancel">{{ $t('取消读取') }}</button>
      <button v-if="waiting.length" class="secondary-button icon-label" type="button" :disabled="reading || saving" data-testid="read-links" @click="read()">
        <Link2 :size="14" aria-hidden="true" />{{ reading ? $t('正在读取…') : $tf('读取 {count} 个链接', { count: waiting.length }) }}
      </button>
      <button class="primary-button" type="button" :disabled="saving || reading || !chosen.length" data-testid="save-links" @click="save">
        {{ saving ? $t('正在保存…') : chosen.length ? $tf('保存选中的 {count} 个', { count: chosen.length }) : $t('保存选中的岗位') }}
      </button>
      <span role="status">{{ result }}</span>
    </div>
  </div>
</template>
