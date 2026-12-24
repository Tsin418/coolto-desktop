/** The small window beside the user's own browser: it opens, copies one thing and closes. */
import { execFileSync } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";

import { openPage } from "./common.mjs";

/** The clipboard belongs to whoever runs the check, so it is put back. */
function clipboard(text) {
  const [command, args] = process.platform === "win32"
    ? ["powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", text === undefined
      ? "[Console]::OutputEncoding = [Text.Encoding]::UTF8; Get-Clipboard -Raw"
      : "Set-Clipboard -Value $env:COOLTO_CLIPBOARD"]]
    : [text === undefined ? "pbpaste" : "pbcopy", []];
  return execFileSync(command, args, {
    encoding: "utf8", windowsHide: true, env: { ...process.env, COOLTO_CLIPBOARD: text ?? "" },
    ...(text !== undefined && process.platform !== "win32" ? { input: text } : {}),
  }).replace(/\r?\n$/u, "");
}

const isPad = (url) => url.endsWith("/fill-pad.html");

export async function fillWindow(run) {
  const { app } = run;
  const before = clipboard();
  try {
    await openPage(run, "materials", "常用回答");
    await app.click("[data-testid=open-fill-pad]");
    const pad = await app.page("the fill window", isPad);
    const name = await pad.until("the name in the fill window",
      "document.querySelector('[data-pad-id=\"profile:name\"] .pad-value')?.innerText");
    await pad.click("[data-pad-id=\"profile:name\"]");
    await pad.until("the copied mark", "Boolean(document.querySelector('.pad-item.copied [data-pad-id=\"profile:name\"]'))");
    if (clipboard() !== name) throw new Error("The clipboard does not hold the name that was clicked");
    // The window is gone before it can answer the click that closes it.
    // macOS has its own button for that.
    await (process.platform === "darwin" ? pad.js("cooltoPad.close()") : pad.click(".pad-close")).catch(() => undefined);
    for (const deadline = Date.now() + 20_000; (await app.windows()).some(isPad); await sleep(200)) {
      if (Date.now() > deadline) throw new Error("The fill window did not close");
    }
  } finally {
    clipboard(before);
  }
}
