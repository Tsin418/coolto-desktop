import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("every onboarding surface can be left with one press", async () => {
  const [workspace, guide, controller] = await Promise.all([
    source("../src/desktop/renderer/src/onboarding/OnboardingWorkspace.vue"),
    source("../src/desktop/renderer/src/onboarding/OnboardingGuideBar.vue"),
    source("../src/desktop/renderer/src/onboarding/use-onboarding.ts"),
  ]);
  assert.match(workspace, /@click="controller\.skip">\s*\{\{ \$t\('跳过引导'\)/u, "the page that could not start");
  assert.match(workspace, /skip-label="退出示例"/u);
  assert.match(workspace, /@skip="controller\.skip"/u);
  assert.match(workspace, /@later="controller\.leaveSetup"/u);
  assert.match(guide, /skipLabel/u);
  assert.match(controller, /base\.onboarding\.skip\(\)/u);
});

function source(path: string): Promise<string> {
  return readFile(new URL(path, import.meta.url), "utf8");
}
