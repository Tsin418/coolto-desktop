import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

import {
  hostText, onHostLanguageChanged, setHostLanguage, systemLanguage,
} from "../src/desktop/main/host-language.js";
import { firstLocale } from "../src/desktop/renderer/src/i18n/locale.js";

test("native windows speak the language of the app", () => {
  try {
    assert.equal(hostText("显示主窗口"), "显示主窗口");
    let changes = 0;
    const stop = onHostLanguageChanged(() => { changes += 1; });
    setHostLanguage("en-US");
    setHostLanguage("en-US");
    assert.equal(changes, 1, "the tray menu is rebuilt when the language changes");
    assert.equal(hostText("显示主窗口"), "Show main window");
    stop();
  } finally {
    setHostLanguage("zh-CN");
  }
});

test("a first start follows the language of the computer", () => {
  assert.equal(systemLanguage("en-GB"), "en-US");
  assert.equal(systemLanguage("fr"), "en-US");
  assert.equal(systemLanguage("zh-TW"), "zh-CN");
  assert.equal(firstLocale(null, "en-GB"), "en-US");
  assert.equal(firstLocale(null, "zh-Hans-CN"), "zh-CN");
  assert.equal(firstLocale(null, undefined), "zh-CN");
  assert.equal(firstLocale("zh-CN", "en-US"), "zh-CN", "a choice made before is kept");
  assert.equal(firstLocale("en-US", "zh-CN"), "en-US");
});

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : path.endsWith(".ts") ? [path] : [];
  });
}

test("no native dialog, menu or notification is Chinese only", () => {
  // Error texts reach the user through the window, which translates them itself.
  const native = /new Notification\(|dialog\.show|Menu\.buildFromTemplate/u;
  setHostLanguage("en-US");
  try {
    const missing: string[] = [];
    let checked = 0;
    for (const path of files(join(process.cwd(), "src/desktop/main"))) {
      const text = readFileSync(path, "utf8");
      if (!native.test(text)) continue;
      const code = text.replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gmu, "")
        .replace(/^.*(?:new Error\(|_not_found|function uploadReason|return ).*$/gmu, "");
      for (const [, value] of code.matchAll(/"((?:[^"\\\n]|\\.)*\p{Script=Han}(?:[^"\\\n]|\\.)*)"/gu)) {
        checked += 1;
        const at = code.indexOf(`"${value}"`);
        const wrapped = /hostText\([^;]*$/u.test(code.slice(Math.max(0, at - 400), at));
        if (path.endsWith("browser-context-menu.ts")) continue; // Has both languages of its own.
        if (!wrapped || hostText(value!) === value) missing.push(`${path}: ${value}`);
      }
    }
    assert.ok(checked > 10);
    assert.deepEqual(missing, []);
  } finally {
    setHostLanguage("zh-CN");
  }
});

test("month and date fields follow the language of the app", () => {
  // Without it Chromium writes them in the system's language: "2021年03月" in the English app.
  const main = readFileSync(join(process.cwd(), "src/desktop/main/index.ts"), "utf8");
  assert.match(main, /enableBlinkFeatures: "LangAttributeAwareFormControlUI"/u);
});
