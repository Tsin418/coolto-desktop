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
  assert.match(row, /@keydown\.enter\.self="!blocked\(conversation\.id\) && \$emit\('select', conversation\.id\)"/u,
    "Enter on a row button also switches the conversation");
  // `.self.prevent` (not `.prevent.self`) keeps Space working on the nested buttons.
  assert.match(row, /@keydown\.space\.self\.prevent="!blocked\(conversation\.id\) && \$emit\('select', conversation\.id\)"/u,
    "Space on a row button is swallowed by the row");
  assert.doesNotMatch(row, /@keydown\.(enter|space)(\.prevent)?="/u);
});

test("the open menu of a conversation stays above the rows below while it is pressed", async () => {
  const css = await source("styles/base-sidebar-conversations.css");
  // Pressing the menu also pressed its row; the scaled row let the next rows cover the menu,
  // so "delete" never received its click. The menu lies beside the row now.
  assert.match(css, /\.conversation-item:has\(> \.conversation-menu\) \{\s*z-index: 1;/u);
  const sidebar = (await source("components/Sidebar.vue")).replace(/\r\n/gu, "\n");
  const row = sidebar.slice(sidebar.indexOf('class="conversation-row"'));
  const inside = row.slice(0, row.indexOf("</div>"));
  assert.doesNotMatch(inside, /<button|conversation-menu/u, "a button in a button");
});
