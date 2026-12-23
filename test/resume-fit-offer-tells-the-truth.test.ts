import assert from "node:assert/strict";
import test from "node:test";

import { resumeHostLabel } from "../src/desktop/renderer/src/resume-workspace/resume-host-label.js";
import { resumeFitOffer } from "../src/desktop/renderer/src/resume-workspace/resume-fit-offer.js";
import { setLocale, translate } from "../src/desktop/renderer/src/i18n/locale.js";
import { withResumeLayout } from "../src/resume/layout-text-size.js";
import { createReadySaveFixture } from "./support/resume-save-fixture.js";

type Draft = Parameters<typeof resumeFitOffer>[0];

async function draft(share: number, size: number, printed?: number): Promise<Draft> {
  const { ready } = await createReadySaveFixture();
  return {
    pendingChange: null,
    structure: withResumeLayout(ready.structure, { spacingPercent: 100, textSizePercent: size }),
    compileResult: { ...ready.compileResult, usageRatio: share,
      ...(printed ? { printedUsageRatio: printed } : {}),
      pageCount: printed && printed > 1 ? 2 : 1, overflowPx: printed && printed > 1 ? 30 : 0,
      violations: share < 0.92 ? [{ code: "page_underfilled", message: "" }] : [] },
  } as Draft;
}

test("a short page offers the layout next to adding experiences, a full page offers nothing", async () => {
  const short = resumeFitOffer(await draft(0.41, 100));
  assert.equal(short?.action, "fit");
  assert.match(short!.text, /补充真实经历/u);
  assert.equal(resumeFitOffer(await draft(0.95, 100)), undefined);
  assert.equal(resumeFitOffer({ ...await draft(0.41, 100), pendingChange: {} } as Draft), undefined);
});

test("an enlarged page still says that the content is short, and by how much", async () => {
  const enlarged = resumeFitOffer(await draft(0.8, 114, 0.96));
  assert.deepEqual([enlarged?.action, enlarged?.percent], ["reset", 80]);
  assert.match(enlarged!.text, /内容仍偏少，只是调整了版面/u);
  assert.equal(resumeFitOffer(await draft(0.93, 114, 1.05))?.action, "fit");
});

test("the notice and the version names are in English in the English interface", async () => {
  setLocale("en-US");
  try {
    for (const value of [await draft(0.41, 100), await draft(0.8, 114, 0.96), await draft(0.93, 114, 1.05)]) {
      assert.doesNotMatch(translate(resumeFitOffer(value)!.text), /\p{Script=Han}/u);
    }
    for (const label of ["适应页面", "调整字号", "还原默认"]) {
      assert.doesNotMatch(resumeHostLabel(label), /\p{Script=Han}/u);
    }
  } finally {
    setLocale("zh-CN");
  }
});
