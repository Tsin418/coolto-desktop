<script setup lang="ts">
/** One line on taking a job over from the user's own browser, with the keys of this computer. */
import { desktopApi } from "../lib/desktop-api";
import "./paste-job.css";

const keys = desktopApi.platform === "darwin" ? "⌘" : "Ctrl+";
</script>

<template>
  <p class="browser-copy-tip">{{ $tf('在自己的浏览器里看到岗位？在那一页按 {keys}A、{keys}C，回到这里按 {keys}V 就能收下。', { keys }) }}</p>
</template>
