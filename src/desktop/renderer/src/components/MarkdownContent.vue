<script setup lang="ts">
import DOMPurify from "dompurify";
import MarkdownIt from "markdown-it";
import { computed, ref } from "vue";

import { ipcErrorText } from "../app/ipc-error-text";
import { desktopApi } from "../lib/desktop-api";

const props = defineProps<{
  content: string;
}>();

const markdown = new MarkdownIt({
  html: false,
  breaks: true,
  linkify: true,
  typographer: true,
});
/**
 * Only the description of a picture. Its address may come from a web page or a mail, and this window
 * is a local page: for "//host/share/a.png" Windows would connect to that host and sign in to it.
 */
markdown.renderer.rules.image = (tokens, index, options, env, self) =>
  markdown.utils.escapeHtml(self.renderInlineAsText(tokens[index]!.children ?? [], options, env));

const rendered = computed(() =>
  DOMPurify.sanitize(markdown.render(props.content), {
    USE_PROFILES: { html: true },
  }),
);

const linkError = ref<string>();
/** The window itself never navigates, so a link only does something when it goes to the browser. */
async function openLink(event: MouseEvent): Promise<void> {
  const link = (event.target as Element | null)?.closest?.("a[href]");
  if (!link) return;
  event.preventDefault();
  linkError.value = undefined;
  try {
    await desktopApi.shell.openExternal(link.getAttribute("href")!);
  } catch (error: unknown) {
    linkError.value = ipcErrorText(error);
  }
}
</script>

<template>
  <div class="markdown-content" @click="openLink" @auxclick="openLink" v-html="rendered" />
  <p v-if="linkError" class="form-error" role="alert">{{ linkError }}</p>
</template>
