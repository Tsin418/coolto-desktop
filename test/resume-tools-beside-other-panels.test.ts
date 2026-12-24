import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";

import { loadComponent, mountSfc, registerSfc, stubs } from "./support/tracker-sfc.js";

// With a match report open, the header still offered to save and export a resume that was nowhere
// on the screen, and "export" beside the report reads as if it exported the report.
registerSfc(["ChatHeader", "ResumeToolbar"]);

const draft: any = {
  artifactId: "a", revision: 1, title: "简历", workspaceStatus: "ready", checkpoints: [],
  compileResult: { pageCount: 1, usageRatio: 0.95, violations: [] },
  generationReadiness: { ready: true, blockers: [], warnings: [] },
  quality: { pageUsageRatio: 0.95, minimumBulletTailRatio: 0.8, minimumBulletTailTargetRatio: 0.66, factIntegrity: "passed", jdCoverage: null },
  pendingChange: null, deliveryManifest: { consumer: "preview" },
};

async function labels(props: Record<string, unknown>): Promise<string[]> {
  const { root, unmount } = mountSfc(await loadComponent("ChatHeader"), {
    title: "t", sidebarOpen: true, artifactOpen: true, browserOpen: false, resumeDraft: draft,
    lineSpacingPercent: 100, lineSpacingMaximum: 135, ...props,
  });
  const found = [...stubs("IconButton").map((button) => String(button.label)),
    ...root.byClass("resume-tool-button").map((button) => button.text.trim())];
  unmount();
  return found.filter((label) => /高级详情|保存|导出 PDF/u.test(label));
}

test("the header acts on a resume only while that resume is on the screen", async () => {
  assert.equal((await labels({})).length, 3);
  assert.deepEqual(await labels({ otherPanelOpen: true }), []);
  const host = readFileSync("src/desktop/renderer/src/app/ChatHeaderHost.vue", "utf8");
  assert.match(host, /:other-panel-open="activeArtifactType !== 'resume'"/u);
});

test("the quotes in a match report keep their icon and stand close to their requirement", () => {
  const css = readFileSync("src/desktop/renderer/src/styles/base-match-panel.css", "utf8");
  assert.ok(/\.match-evidence-item svg \{[^}]*flex: 0 0 auto/u.test(css));
  // The lists set their own gaps; the browser's paragraph margins came on top of them.
  assert.ok(/:where\(\.match-report-panel\) p \{\s*margin: 0;/u.test(css));
});

// These lists and panels kept the grey system scrollbar with arrows beside the App's own.
test("the lists and panels of the main window use the App scrollbar", () => {
  const panes = ["resume-editor-viewport", "jd-detail-panel", "match-report-panel", "task-inspector", "tasks-list-pane",
    "experience-list-pane", "experience-detail-scroll", "experience-editor-scroll", "repository-list-pane",
    "repository-detail-scroll", "material-list-pane", "material-detail-panel"];
  const root = "src/desktop/renderer/src/";
  const markup = readdirSync(root, { recursive: true, encoding: "utf8" }).filter((name) => name.endsWith(".vue"))
    .map((name) => readFileSync(root + name, "utf8")).join("\n");
  assert.deepEqual(panes.filter((pane) => markup.includes(`class="${pane}"`)
    || !markup.includes(`class="${pane} app-scrollbar"`)), []);
});

// "Waiting for your a…" lost its end, and the descenders of the letters were cut off as well.
test("the task button of the browser window has room for its English text", () => {
  const css = readFileSync("src/desktop/renderer/src/browser-shell/BrowserAgentCapsule.vue", "utf8");
  assert.ok(Number(/\.agent-capsule \{[^}]*flex: 0 1 (\d+)px/u.exec(css)?.[1]) >= 290);
  assert.ok(/\.capsule-summary \{[^}]*line-height: 1\.5/u.test(css));
});

test("the search field of the experience library shows its whole English hint", async () => {
  const { setLocale, translate } = await import("../src/desktop/renderer/src/i18n/locale.js");
  setLocale("en-US");
  try { assert.ok(translate("搜索经历、组织、标签或正文").length < 41); } finally { setLocale("zh-CN"); }
});
