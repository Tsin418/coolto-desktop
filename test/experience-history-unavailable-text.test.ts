import assert from "node:assert/strict";
import test from "node:test";

import { mountComposable } from "./support/renderer-mount.js";

// Reading history never needs a network here: either the older versions are not on this
// computer, or reading them failed. Both used to say "an internet connection is required".
let history: () => Promise<unknown> = async () => undefined;
Object.assign(globalThis as any, {
  window: Object.assign(new EventTarget(), {
    coolto: { auth: { onSyncCompleted: () => () => undefined }, experiences: { history: () => history() } },
  }),
});
const hook = "../src/desktop/renderer/src/experiences/use-experience-history.js";
const { useExperienceHistory } = await import(hook) as { useExperienceHistory(source: () => unknown): any };
const experience = { id: "exp-1", currentRevisionId: "rev-1", entityVersion: 3, updatedAt: "2026-12-01T00:00:00.000Z" };

async function shown(answer: () => Promise<unknown>): Promise<string> {
  history = answer;
  const { result, unmount } = mountComposable<any>(() => useExperienceHistory(() => experience));
  result.open.value = true;
  await result.load(false);
  const text = result.error.value as string;
  unmount();
  return text;
}

test("history that is not on this computer is not blamed on the network", async () => {
  const text = await shown(async () => ({ items: [], nextCursor: null, pendingRevision: null, unavailable: true }));
  assert.equal(text, "更早的版本没有保存在这台电脑上，当前正文可正常使用。");
});

test("history that could not be read says so and does not claim it is gone", async () => {
  const text = await shown(async () => { throw new Error("database is locked"); });
  assert.equal(text, "版本记录读取失败，请重试。当前正文可正常使用。");
});
