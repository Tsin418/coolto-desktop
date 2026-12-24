// Accepting an offer meant leaving the comparison for the edit form and its drop-down.
import assert from "node:assert/strict";
import test from "node:test";

import { applicationRecord, loadComponent, mountSfc, registerSfc, settle } from "./support/tracker-sfc.js";

registerSfc(["ApplicationOfferCompare", "TodayDoneBar", "TodayWrapUp", "TodaySection"]);
const saved: string[] = [];
let stored = applicationRecord("app-a", { status: "offer", companyName: "云帆" });
(globalThis as any).window = { addEventListener() {}, removeEventListener() {}, coolto: { applications: {
  get: async () => structuredClone(stored),
  prepareUpdate: async ({ changes }: any) => { saved.push(changes.offer?.decision ?? "none"); stored = { ...stored, offer: changes.offer }; return { id: "p" }; },
  executeProposal: async () => stored,
} } };

test("an offer is accepted from the comparison, after one question, and can be taken back", async () => {
  const other = applicationRecord("app-b", { status: "offer", companyName: "晴川" });
  const view = mountSfc(await loadComponent("ApplicationOfferCompare"), {
    applications: [stored, other], all: [stored, other], interviews: [], reload: async () => undefined,
  });
  await settle();
  const button = (label: string) => view.root.byTag("button").find((node) => node.text.trim() === label);
  button("接受")!.props.onClick({});
  await settle();
  assert.deepEqual(saved, [], "the first press only asks");
  // The second press of a double click lands where the first one was.
  button("确认接受")!.props.onClick({ detail: 2 });
  await settle();
  assert.deepEqual(saved, [], "a double click only asks");
  button("确认接受")!.props.onClick({ detail: 1 });
  await settle(); await settle();
  assert.deepEqual(saved, ["accepted"]);
  assert.match(view.root.text, /已记为接受 云帆 的 Offer，记得回复对方/u, "nothing was sent to the employer");
  button("撤销")!.props.onClick({});
  await settle(); await settle();
  assert.deepEqual(saved, ["accepted", "none"]);
  view.unmount();
});
