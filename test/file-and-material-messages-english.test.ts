import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

import { setLocale } from "../src/desktop/renderer/src/i18n/locale.js";
import type * as ErrorText from "../src/desktop/renderer/src/app/ipc-error-text.js";
import { readableParseError } from "../src/files/file-parse-errors.js";

const load = async <T>(path: string): Promise<T> => await import(path) as T;
const { ipcErrorText } = await load<typeof ErrorText>("../src/desktop/renderer/src/app/ipc-error-text.js");
const HAN = /\p{Script=Han}/u;

/** The files whose errors the user reads: a chosen file, a pasted link, the material library. */
const SOURCES = ["src/files", "src/net", "src/material", "src/desktop/main/material"]
  .flatMap((folder) => readdirSync(folder).filter((name) => name.endsWith(".ts")).map((name) => join(folder, name)))
  // Checks of a backup file and of host contracts; the material page never shows them as they are.
  .filter((path) => !/material-(?:export-restore-validation|host-contract|root-lock|repository|tool-adapter|normalizer)/u.test(path));

function thrown(): string[] {
  const found = new Set<string>();
  for (const path of SOURCES) {
    const source = readFileSync(path, "utf8");
    for (const match of source.matchAll(/new Error\(\s*(?:"([^"]+)"|`([^`]+)`)/gu)) {
      const text = (match[1] ?? match[2]!).replace(/\$\{allowImages[^}]*\}/u, "、PNG、JPG").replace(/\$\{[^}]*\}/gu, "18");
      if (HAN.test(text)) found.add(text);
    }
  }
  return [...found];
}

function english(message: string): string {
  setLocale("en-US");
  try {
    return ipcErrorText(new Error(`Error invoking remote method 'material:import': Error: ${message}`));
  } finally {
    setLocale("zh-CN");
  }
}

test("errors about files, links and materials are English in English mode", () => {
  const messages = thrown();
  assert.ok(messages.length > 40, `found only ${messages.length}`);
  assert.deepEqual(messages.filter((message) => HAN.test(english(message))), []);
});

test("the name of the file stays as it is", () => {
  const password = Object.assign(new Error("No password given"), { name: "PasswordException" });
  const cases = [
    readableParseError("pdf", "张三简历.pdf", new Uint8Array(), password),
    readableParseError("pdf", "张三简历.pdf", new Uint8Array(), new Error("x")),
    readableParseError("docx", "张三简历.pdf", new Uint8Array(), new Error("x")),
    readableParseError("docx", "张三简历.pdf", Buffer.from("d0cf11e0a1b11ae1", "hex"), new Error("x")),
    new Error("未能从 张三简历.pdf 提取文本"),
    new Error("附件超过 20MB：张三简历.pdf"),
  ];
  for (const { message } of cases) {
    const text = english(message);
    assert.match(text, /“张三简历\.pdf”/u);
    assert.doesNotMatch(text.replace("张三简历", ""), HAN, text);
  }
});
