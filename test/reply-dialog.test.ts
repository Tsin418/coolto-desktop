import assert from "node:assert/strict";
import test from "node:test";

import {
  applicationRecord, interviewRecord, loadComponent, mountSfc, registerSfc, settle, type FakeNode,
} from "./support/tracker-sfc.js";

registerSfc(["ReplyDialog", "ReplyOptions"]);
const dialog = await loadComponent("ReplyDialog", "reply");

const notes = new Map<string, string>();
let created = 0;
(globalThis as any).HTMLElement = class {};
(globalThis as any).document = { querySelectorAll: () => [], activeElement: null };
Object.defineProperty(globalThis, "navigator", { value: { clipboard: { writeText: async () => undefined } }, configurable: true });
(globalThis as any).localStorage = { getItem: () => null, setItem: () => undefined };

const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString();
let offered: any;
let pending: any;
const api = {
  applications: {
    get: async () => offered ?? applicationRecord("星河科技", { id: "a", jdId: null }),
    prepareUpdate: async ({ changes }: any) => { pending = changes; return { id: "u" }; },
    executeProposal: async () => { offered = { ...offered, ...pending }; return offered; },
  },
  tracker: { overview: async () => ({ interviews: [
    interviewRecord("done", { applicationId: "a", status: "completed", scheduledAt: day(-5) }),
    interviewRecord("next", { applicationId: "a", roundNumber: 2, scheduledAt: day(5) }),
  ], notes: [], reminders: [], statusEvents: [] }) },
  profile: { get: async () => ({ fullName: "李敏" }) },
  apply: {},
  replySources: { get: async () => undefined },
  notes: {
    prepareCreate: async ({ value }: any) => ({ id: `create:${value.content}` }),
    prepareDelete: async (id: string) => ({ id: `delete:${id}` }),
    executeProposal: async (proposal: string) => {
      if (proposal.startsWith("delete:")) { notes.delete(proposal.slice(7)); return { id: proposal }; }
      const id = `n${created += 1}`;
      notes.set(id, proposal);
      return { id };
    },
  },
};

async function open(kind: string) {
  notes.clear();
  const page = mountSfc(dialog, { api, request: { applicationId: "a", kind } });
  await settle();
  const find = (id: string) => page.root.find((node) => node.props["data-testid"] === id)[0];
  const click = async (id: string) => {
    const node = find(id) as FakeNode;
    assert.ok(node, `no ${id} in: ${page.root.text}`);
    await node.props.onClick({});
    await settle();
  };
  const body = () => (find("reply-body") as FakeNode).value;
  return { ...page, find, click, body };
}

test("copying again after it was noted adds no second note, and the one note can still be taken back", async () => {
  const page = await open("confirm");
  await page.click("reply-copy");
  await page.click("reply-record");
  assert.equal(notes.size, 1);
  await page.click("reply-copy");
  assert.equal(page.find("reply-record"), undefined);
  await page.click("reply-en");
  await page.click("reply-copy");
  assert.equal(page.find("reply-record"), undefined);
  await page.click("reply-undo");
  assert.equal(notes.size, 0);
  await page.click("reply-copy");
  assert.ok(page.find("reply-record"), "it can be noted again once taken back");
  page.unmount();
});

test("a follow-up never calls an interview that is still to come one that took place", async () => {
  const page = await open("follow_up");
  const then = new Date(day(-5));
  assert.match(page.body(), new RegExp(`我在${then.getMonth() + 1}月${then.getDate()}日参加了`, "u"));
  page.unmount();
});

test("a refusal or an acceptance that was sent also records the answer, and can be taken back", async () => {
  for (const [kind, decision, label] of [["decline", "declined", /发了，记为已婉拒/u], ["accept", "accepted", /发了，记为已接受/u]] as const) {
    offered = applicationRecord("星河科技", { id: "a", jdId: null, status: "offer", offer: { decision: "pending", salary: "30k" } });
    const page = await open(kind);
    await page.click("reply-copy");
    assert.match((page.find("reply-record") as FakeNode).text, label);
    assert.equal(offered.offer.decision, "pending", "copying decides nothing");
    await page.click("reply-record");
    assert.equal(offered.offer.decision, decision);
    await page.click("reply-undo");
    assert.deepEqual([offered.offer.decision, offered.offer.salary, notes.size], ["pending", "30k", 0]);
    page.unmount();
  }
  offered = undefined;
});
