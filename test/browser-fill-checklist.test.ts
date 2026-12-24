import assert from "node:assert/strict";
import test from "node:test";


type Listener = (payload: unknown) => void;
interface Progress {
  mount(): void;
  left: { value: unknown[] };
  reviewed: { value: { label: string }[] };
  revealField(fillId: string): Promise<boolean>;
}

test("what is left for the user stays after the review, and goes with the next filling", async () => {
  const listeners = new Map<string, Listener>();
  const shown: string[] = [];
  const on = (name: string) => (listener: Listener) => { listeners.set(name, listener); return () => undefined; };
  Object.assign(globalThis, { window: { coolto: { browser: {
    onFillProgress: on("progress"), onReviewDecision: on("decision"), onReviewComplete: on("complete"),
    onCaptchaDetected: on("captcha"), revealField: async (id: string) => { shown.push(id); return true; },
  } } } });
  // Read after the window above exists: the api is picked up when the module loads.
  // A path the node type check does not follow: the renderer has its own.
  const path = "../src/desktop/renderer/src/browser/use-fill-progress.js";
  const { useFillProgress } = await import(path) as { useFillProgress: () => Progress };
  const progress = useFillProgress();
  progress.mount();
  const record = { fillId: "a", label: "姓名", elementType: "input", writtenValue: "林知夏", decision: "pending" };
  const left = [{ label: "性别", personal: true, fillId: "g", reason: "yours" }];
  listeners.get("progress")!({ records: [record], reviewing: true, left });
  listeners.get("complete")!({ action: "accepted", acceptedCount: 1, rejectedCount: 0 });
  listeners.get("progress")!({ records: [], reviewing: false });
  assert.deepEqual(progress.left.value, left);
  assert.equal(progress.reviewed.value[0]?.label, "姓名");
  assert.equal(await progress.revealField("g"), true);
  assert.deepEqual(shown, ["g"]);
  listeners.get("progress")!({ records: [record], reviewing: false });
  assert.deepEqual([progress.left.value, progress.reviewed.value], [[], []]);
});
