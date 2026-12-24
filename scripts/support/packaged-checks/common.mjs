import { readdir, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

export async function freeComposer({ app }) {
  await app.until("a free composer", "!document.querySelector('[data-testid=chat-composer-stop]')", 30_000);
}

/** Sends a message and waits for `answered`, an expression that is true in the page once it is there. */
export async function ask({ app }, text, answered, timeoutMs = 60_000) {
  await freeComposer({ app });
  await app.fill("[data-testid=chat-composer-input]", text);
  await app.click("[data-testid=chat-composer-send]");
  await app.until(`an answer to: ${text.split("\n")[0]}`, answered, timeoutMs);
}

export const CARD = "Boolean(document.querySelector('[data-testid=approval-accept]'))";
export const says = (text) => `document.body.innerText.includes(${JSON.stringify(text)})`;

/** Accepts the card the app shows before it writes anything, and waits until it is done. */
export async function approve({ app }) {
  await app.until("the end of the answer", "!document.querySelector('[data-testid=chat-composer-stop]')", 30_000);
  await app.click("[data-testid=approval-accept]", 30_000);
  await app.until("the accepted card to finish", "!document.querySelector('[data-testid=approval-card]')", 60_000);
}

/** Opens a page of the sidebar, at one of its tabs when it has some. */
export async function openPage({ app }, page, tab) {
  await app.click(`[data-nav=${page}]`);
  if (tab) await app.click({ css: ".page-tabs button", text: tab });
}

/** With data the app starts at today: opens the last chat from there. */
export async function openLastChat({ app }, timeoutMs = 30_000) {
  const composer = "Boolean(document.querySelector('[data-testid=chat-composer-input]'))";
  await app.until("the start page", `${composer} || document.querySelector('[data-nav][aria-current=page]')`, timeoutMs);
  if (await app.js(composer)) return;
  await app.click(".conversation-row");
  await app.until("the last chat", composer);
}

export async function openSettings({ app }, section) {
  await app.click(".user-menu-trigger");
  await app.click("设置");
  await app.click(`[data-settings-nav=${section}]`);
}

export async function closeSettings({ app }) {
  await app.press("Escape");
  await app.until("closed settings", "!document.querySelector('[data-settings-shell]')");
}

/** Takes the file the app saved through a file dialog, and removes it so that the next one is new. */
export async function savedFile({ dialogs }, extension) {
  const deadline = Date.now() + 20_000;
  for (;;) {
    const name = (await readdir(dialogs)).find((item) => item.endsWith(extension));
    const bytes = name && await readFile(join(dialogs, name));
    if (bytes?.length) {
      await rm(join(dialogs, name));
      return { name, bytes };
    }
    if (Date.now() > deadline) throw new Error(`The app saved no ${extension} file`);
    await sleep(200);
  }
}

export function plain(text) {
  return text.replace(/\s+/gu, "");
}
