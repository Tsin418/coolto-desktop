import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test, { after } from "node:test";

import { loadComponent, mountSfc, registerSfc } from "./support/tracker-sfc.js";

registerSfc(["ChatRunTerminal"]);
const { regenerateResume } = await import(
  new URL("../src/desktop/renderer/src/app/regenerate-resume.ts", import.meta.url).href);
const { setLocale, translate } = await import("../src/desktop/renderer/src/i18n/locale.js");
after(() => setLocale("zh-CN"));

const terminal = {
  status: "needs_user_decision", canContinue: false, artifactId: "draft-1", updatedAt: "2026-12-23T00:00:00.000Z",
  message: "这份简历写好以后，它用到的资料有变化：经历「星河」的起止时间改过。经历「Atlas」的正文改过。" +
    "点“用最新资料重新生成”，助手会按现在的资料重写。不想重写，也可以在预览里手动修改。",
};

const title = "Your data has changed";

test("the card says what changed and offers to write the resume again", async () => {
  for (const [locale, sentence, button] of [
    ["zh-CN", /经历「星河」的起止时间改过。经历「Atlas」的正文改过。/u, "用最新资料重新生成"],
    ["en-US", /The dates of “星河” changed\. The text of “Atlas” changed\./u, "Write it again with the latest data"],
  ] as const) {
    setLocale(locale);
    let asked = 0;
    const { root, unmount } = mountSfc(await loadComponent("ChatRunTerminal"),
      { terminal: { ...terminal, regenerate: { language: "zh-CN" } }, onRegenerate: () => { asked += 1; } });
    assert.match(root.text, sentence);
    // The app translates fixed labels in the page itself; here they keep their source text.
    const action = root.byClass("secondary-button").find((item) => item.text.trim() === "用最新资料重新生成");
    assert.equal(translate("用最新资料重新生成"), button);
    assert.equal(translate("资料有变化"), locale === "en-US" ? title : "资料有变化");
    (action!.props.onClick as () => void)();
    assert.equal(asked, 1);
    unmount();
  }
});

test("writing it again leaves the old draft and keeps the job and the language", async () => {
  setLocale("zh-CN");
  const steps: unknown[] = [];
  const shell = {
    clearResumeOperationContext: async () => { steps.push("clear"); },
    send: async (...input: unknown[]) => { steps.push(input); },
  };
  await regenerateResume(shell, { ...terminal, regenerate: { language: "en-US" } } as never);
  await regenerateResume(shell, { ...terminal, regenerate: { language: "zh-CN", jd: { jdId: "jd-1", title: "后端" } } } as never);
  assert.deepEqual(steps, [
    "clear", ["请基于我的全部经历生成一份不关联任何 JD 的高质量一页通用简历。简历用英文写。"],
    "clear", ["请为岗位「后端」生成针对性简历。简历用中文写。", undefined, { jdId: "jd-1", title: "后端", action: "generate" }],
  ]);
  // The app may be English while the resume is Chinese.
  setLocale("en-US");
  await regenerateResume(shell, { ...terminal, regenerate: { language: "zh-CN", jd: { jdId: "jd-1", title: "后端" } } } as never);
  assert.equal((steps.at(-1) as string[])[0], "Create a tailored resume for the job “后端”. Write the resume in Chinese.");
});

test("the card at the end of a run is scrolled into view, also without a new answer", async () => {
  const shell = await readFile(new URL("../src/desktop/renderer/src/app/use-app-shell.ts", import.meta.url), "utf8");
  assert.match(shell, /useChatScroll\([\s\S]*session\.running, \(\) => [^\n]*lastRun\?\.updatedAt,\s*\], \[/u);
});
