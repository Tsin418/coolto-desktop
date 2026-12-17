import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

async function source(name: string): Promise<string> {
  return readFile(new URL(`../src/desktop/renderer/src/${name}`, import.meta.url), "utf8");
}

function conversationRow(sidebar: string): string {
  const start = sidebar.indexOf('class="conversation-row"');
  assert.ok(start > 0, "conversation row not found");
  const open = sidebar.lastIndexOf("<div", start);
  return sidebar.slice(open, sidebar.indexOf(">", start) + 1);
}

test("conversation row keys only switch chats when the row itself has focus", async () => {
  const row = conversationRow(await source("components/Sidebar.vue"));
  // Enter / Space on the row's options, rename or delete buttons bubble to the row.
  assert.match(row, /@keydown\.enter\.self="!generating && \$emit\('select', conversation\.id\)"/u,
    "Enter on a row button also switches the conversation");
  // `.self.prevent` (not `.prevent.self`) keeps Space working on the nested buttons.
  assert.match(row, /@keydown\.space\.self\.prevent="!generating && \$emit\('select', conversation\.id\)"/u,
    "Space on a row button is swallowed by the row");
  assert.doesNotMatch(row, /@keydown\.(enter|space)(\.prevent)?="/u);
});
