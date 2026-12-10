import assert from "node:assert/strict";
import test from "node:test";

import {
  rendererSafeError,
  rendererSafeEventText,
  sanitizeRendererText,
} from "../src/desktop/main/ipc-error-sanitizer.js";

test("absolute paths are reduced to their last segment on every platform form", () => {
  const cases: Array<[string, string]> = [
    ["EBUSY: resource busy or locked, open 'C:\\Users\\Alice Smith\\Documents\\My Resume (1).pdf'",
      "EBUSY: resource busy or locked, open 'My Resume (1).pdf'"],
    ["无法读取 D:/资料/简历/张三-简历.pdf，请重试", "无法读取 张三-简历.pdf，请重试"],
    ["EACCES: permission denied, open '\\\\fileserver\\share\\cv\\resume.docx'",
      "EACCES: permission denied, open 'resume.docx'"],
    ["open \\\\?\\C:\\Users\\alice\\very-long\\notes.txt failed", "open notes.txt failed"],
    ["ENOENT: no such file or directory, open '/private/var/folders/x1/abc/T/coolto-1/a.json'",
      "ENOENT: no such file or directory, open 'a.json'"],
    ["copy C:\\a\\b.txt to E:\\c\\d.txt failed", "copy b.txt to d.txt failed"],
    ["load file:///Users/alice/Library/Application%20Support/Coolto/index.html", "load file://index.html"],
    ["{\"path\":\"C:\\\\Users\\\\alice\\\\x.json\"}", "{\"path\":\"x.json\"}"],
  ];
  for (const [input, expected] of cases) assert.equal(sanitizeRendererText(input), expected);
});

test("text without an absolute path is left exactly as it was", () => {
  for (const text of [
    "简历文件正在被其他程序占用，请关闭后重试。",
    "请求失败：https://api.example.com/v1/chat/completions 返回 502",
    "stale_candidate_revision: expectedRevision 3",
    "resume-drafts: draft is locked; ratio 3:4 at 12:30",
    "Error: insufficient_credits (402)",
    "relative paths like drafts/a.json stay",
  ]) {
    assert.equal(sanitizeRendererText(text), text);
  }
});

test("a system error's own path and dest are replaced, including the macOS /private realpath form", () => {
  const error = Object.assign(new Error(
    "EPERM: operation not permitted, rename '/private/var/data/x/a.tmp' -> '/srv/coolto/data/a.json'",
  ), { code: "EPERM", errno: -1, syscall: "rename", path: "/var/data/x/a.tmp", dest: "/srv/coolto/data/a.json" });
  const safe = rendererSafeError(error) as Error & Record<string, unknown>;
  assert.notEqual(safe, error);
  assert.equal(safe.message, "EPERM: operation not permitted, rename 'a.tmp' -> 'a.json'");
  assert.equal(safe.code, "EPERM");
  assert.equal(safe.errno, -1);
  assert.equal(safe.syscall, "rename");
  assert.equal(safe.path, undefined);
  assert.equal(safe.dest, undefined);
  assert.equal(String(safe), "Error: EPERM: operation not permitted, rename 'a.tmp' -> 'a.json'");
  assert.doesNotMatch(safe.stack ?? "", /\/srv\/coolto|\/var\/data/u);
});

test("errors and strings without a path keep their identity; custom names survive", () => {
  const plain = Object.assign(new Error("窗口置顶状态无效"), { code: "E_INVALID" });
  assert.equal(rendererSafeError(plain), plain);
  assert.equal(rendererSafeError("busy"), "busy");
  assert.equal(rendererSafeError(42), 42);
  class StoreError extends Error { public override name = "StoreError"; }
  const named = rendererSafeError(new StoreError("cannot open C:\\data\\store.db")) as Error;
  assert.equal(String(named), "StoreError: cannot open store.db");
  assert.equal(rendererSafeError("open 'C:\\data\\x.pdf'"), "open 'x.pdf'");
});

test("event text fields are scrubbed on a copy; untouched events keep their identity", () => {
  const event = { type: "approval.failed", requestId: "r1", message: "EBUSY: open 'C:\\Users\\a\\x.pdf'" };
  assert.deepEqual(rendererSafeEventText(event), { ...event, message: "EBUSY: open 'x.pdf'" });
  assert.equal(event.message, "EBUSY: open 'C:\\Users\\a\\x.pdf'", "the original event is not mutated");
  const notice = { type: "assistant.notice", message: { content: "C:\\x" } };
  assert.equal(rendererSafeEventText(notice), notice);
});
