import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { OriginalFileCopies } from "../src/desktop/main/original-files/original-file-copies.js";
import { knownTexts } from "../src/desktop/renderer/src/i18n/locale.js";

// Uploaded resumes and materials are stored encrypted: nothing in the app could show them again.
const directory = await mkdtemp(join(tmpdir(), "coolto-original-copy-"));
test.after(() => rm(directory, { recursive: true, force: true, maxRetries: 5 }));
const resume = { kind: "delivery_resume", id: "r-1" } as const;
const content = new TextEncoder().encode("%PDF-1.7 原件");

function host(choose: string | undefined, openResult = "") {
  const log: string[] = [];
  const copies = new OriginalFileCopies({
    read: async (file) => { log.push(`read ${file.kind} ${file.id}`); return { filename: "张三 简历.pdf", content }; },
    choosePath: async (name) => { log.push(`choose ${name}`); return choose; },
    openPath: async (path) => { log.push(`open ${path}`); return openResult; },
    showInFolder: (path) => { log.push(`show ${path}`); },
  });
  return { copies, log };
}

test("a copy gets the original name and content, and can then be opened and found", async () => {
  const path = join(directory, "张三 简历.pdf");
  const { copies, log } = host(path);
  const saved = await copies.save(resume);
  assert.deepEqual(saved, { filename: "张三 简历.pdf" }, "the window learns the name, not the path");
  assert.deepEqual(new Uint8Array(await readFile(path)), content);
  await copies.open(resume);
  await copies.show(resume);
  assert.deepEqual(log, ["read delivery_resume r-1", "choose 张三 简历.pdf", `open ${path}`, `show ${path}`]);
});

test("cancelling saves nothing", async () => {
  const { copies } = host(undefined);
  assert.equal(await copies.save(resume), null);
  await assert.rejects(copies.open(resume), /再存一次/u);
});

test("the copy stays the kind of file it is, and never replaces another file unasked", async () => {
  const typed = join(directory, "run.bat");
  assert.deepEqual(await host(typed).copies.save(resume), { filename: "run.bat.pdf" });
  await assert.rejects(stat(typed));
  await writeFile(join(directory, "已有.pdf"), "别的内容");
  await assert.rejects(host(join(directory, "已有")).copies.save(resume), /同名文件/u);
  assert.equal(await readFile(join(directory, "已有.pdf"), "utf8"), "别的内容");
});

test("a copy that was moved, or that nothing can open, is said in plain words", async () => {
  const path = join(directory, "moved.pdf");
  const { copies } = host(path, "Failed to open path");
  await copies.save(resume);
  await assert.rejects(copies.open(resume), /没有能打开它的程序/u);
  await rm(path);
  await assert.rejects(copies.show(resume), /再存一次/u);
  await assert.rejects(host(join(directory, "没有这个文件夹", "a.pdf")).copies.save(resume), (error: Error) => {
    assert.doesNotMatch(error.message, /[\\/]|ENOENT/u, "no path reaches the window");
    return /换一个文件夹/u.test(error.message);
  });
  for (const text of ["原件加密保存在 Coolto 里，其他程序不能直接打开。要查看或发送，请另存一份。", "另存一份…", "打开",
    "在文件夹中显示", "已另存为“{name}”", "这台电脑上没有能打开它的程序，请在文件夹中查看",
    "另存的那份已经不在原来的位置，请再存一次", "那里已经有同名文件，请换一个名字", "没有存成，请换一个文件夹再试"]) {
    assert.ok(knownTexts()[text], `not translated: ${text}`);
  }
});
