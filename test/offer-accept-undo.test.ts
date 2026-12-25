// An offer's terms changed by a notice while 撤销 was still on screen were written back over by it.
import assert from "node:assert/strict";
import test from "node:test";

import { emptyOffer, type ApplicationOffer } from "../src/tracker/offer.js";
import { applicationRecord } from "./support/tracker-sfc.js";

let stored = applicationRecord("app-a", { status: "offer" });
let prepared: ApplicationOffer | null = null;
(globalThis as any).window = { coolto: { applications: {
  get: async () => structuredClone(stored),
  prepareUpdate: async ({ changes }: any) => { prepared = changes.offer; return { id: "p" }; },
  executeProposal: async () => { stored = { ...stored, offer: structuredClone(prepared) }; return stored; },
} } };
// Renderer modules; the variable keeps them out of the Node program of the type check.
const renderer = "../src/desktop/renderer/src/";
const { acceptWork } = await import(`${renderer}today/today-bulk-work.js`);

const offer = (over: Partial<ApplicationOffer> = {}): ApplicationOffer => ({ ...emptyOffer(), salary: 20_000, ...over });

test("taking back an accepted offer keeps the terms that changed since", async () => {
  stored = { ...stored, offer: offer() };
  const { undo } = await acceptWork(structuredClone(stored));
  stored = { ...stored, offer: { ...stored.offer, salary: 23_000, replyBy: "2027-01-08" } };
  await undo();
  assert.deepEqual(stored.offer, offer({ salary: 23_000, replyBy: "2027-01-08" }));
});

test("an answer that was changed since stays as it is now", async () => {
  stored = { ...stored, offer: offer() };
  const { undo } = await acceptWork(structuredClone(stored));
  stored = { ...stored, offer: { ...stored.offer, decision: "declined" } };
  await undo();
  assert.equal(stored.offer.decision, "declined");
});

test("with nothing written down before, taking it back leaves nothing, or only what came since", async () => {
  stored = { ...stored, offer: null };
  await (await acceptWork(structuredClone(stored))).undo();
  assert.equal(stored.offer, null);

  const { undo } = await acceptWork(structuredClone(stored));
  stored = { ...stored, offer: { ...stored.offer, salary: 18_000 } };
  await undo();
  assert.deepEqual(stored.offer, offer({ salary: 18_000 }));
});
