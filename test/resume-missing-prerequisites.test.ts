import assert from "node:assert/strict";
import test, { after } from "node:test";

import { validateToolArguments } from "@earendil-works/pi-ai";

import { COOLTO_SYSTEM_PROMPT } from "../src/agent/system-prompt.js";
import { createRunTerminalForContext } from "../src/desktop/main/agent-runtime-terminal.js";
import { ResumeSourceSnapshotBuilder } from "../src/resume/source-snapshot.js";
import { ResumeWorkspaceStore } from "../src/resume/workspace/workspace-store.js";
import { createResumeWorkspaceTool } from "../src/tools/agent-orchestrated/create-workspace.js";
import { FixtureResumeCompiler } from "./support/resume-workspace-fixture.js";
import { FakeNode, loadComponent, mountSfc, registerSfc } from "./support/tracker-sfc.js";

// A new user asked for a resume and got "Resume generation requires: fullName, phone,
// contactEmail." with nothing to press.
const contact = { fullName: "小明", phone: "13800000000", contactEmail: "me@example.com" };

async function create(profile: Record<string, unknown>, options: { includeEducation?: boolean; includeWork?: boolean; experiences?: string[] } = {}) {
  const store = new ResumeWorkspaceStore();
  const builder = snapshotBuilder(profile, options.includeEducation !== false, options.includeWork !== false);
  const tool = createResumeWorkspaceTool(builder, new FixtureResumeCompiler(), store);
  const run = () => tool.execute("create", { generationStrategy: "general", language: "zh-CN",
    experiences: (options.experiences ?? ["work-1"]).map((experienceId) => ({ experienceId, tier: "main" as const })) });
  return { run, store, tool };
}

function snapshotBuilder(profile: Record<string, unknown>, education: boolean, hasWork: boolean) {
  const source = (id: string, category: string, title: string, content: string) => {
    const revision = { id: `rev-${id}`, experienceId: id, content, source: "manual", revisionHash: `hash-${id}`,
      factBankStatus: "ready", createdAt: "2026-07-01T00:00:00Z" };
    return { id, category, title, organization: "示例", role: "成员", location: null, startDate: "2022-09", endDate: "2026-06",
      tags: [], resumeSectionKey: null, resumeSectionLabel: null, status: "active", currentRevisionId: revision.id,
      currentRevision: revision, revisions: [revision], entityVersion: 1, deletedAt: null,
      createdAt: "2026-07-01T00:00:00Z", updatedAt: "2026-07-01T00:00:00Z" };
  };
  const work = source("work-1", "work", "产品实习", "使用 Python 清洗运营数据。");
  const school = source("edu-1", "education", "示例大学", "本科，计算机。");
  const all = [...(hasWork ? [work] : []), ...(education ? [school] : [])];
  return new ResumeSourceSnapshotBuilder({
    currentUser: { getCurrentUser: async () => ({ id: "user-1", email: "a@example.com" }) },
    profile: { getUserProfile: async () => ({ userId: "user-1", fullName: null, phone: null, contactEmail: null, location: null,
      linkedinUrl: null, githubUrl: null, personalWebsite: null, skills: [], ...profile }) },
    jd: { listJds: async () => ({ items: [], nextCursor: null }), getJd: async () => { throw new Error("no JD here"); } },
    experience: {
      searchExperiences: async ({ category }: { category?: string }) => ({
        items: all.filter((item) => !category || item.category === category), nextCursor: null }),
      getExperience: async (id: string) => structuredClone(all.find((item) => item.id === id)),
    },
  } as never);
}

const textOf = (result: { content: { type: string }[] }) => (result.content[0] as unknown as { text: string }).text;

test("everything missing is named once, in plain words, with both ways to add it", async () => {
  const { run, store } = await create({}, { includeEducation: false });
  const result = await run();
  const said = textOf(result);
  for (const word of ["姓名", "电话", "联系邮箱", "教育经历", "填写个人信息", "prepare_profile_update"]) assert.match(said, new RegExp(word, "u"));
  assert.doesNotMatch(said, /requires|fullName|contactEmail/u);
  assert.deepEqual((result.details as any).missingContact, ["fullName", "phone", "contactEmail"]);
  assert.equal((result.details as any).status, "missing_prerequisites");
  assert.equal(store.latest(), undefined, "nothing is generated from an incomplete profile");
});

test("only what is really missing is named", async () => {
  const phone = await (await create({ ...contact, phone: "  " })).run();
  assert.match(textOf(phone), /电话/u);
  assert.doesNotMatch(textOf(phone), /姓名|联系邮箱|教育经历/u);
  const school = await (await create(contact, { includeEducation: false })).run();
  assert.match(textOf(school), /教育经历/u);
  assert.doesNotMatch(textOf(school), /姓名|填写个人信息/u);
  assert.deepEqual((school.details as any).missingContact, []);
});

test("an empty experience library is explained, not refused in English", async () => {
  const { run, tool } = await create({ ...contact, phone: null }, { experiences: [], includeWork: false });
  assert.equal(validateToolArguments(tool, { type: "toolCall", id: "c", name: tool.name, arguments: {
    generationStrategy: "general", language: "zh-CN", experiences: [] } }).experiences.length, 0, "the assistant can ask with an empty library");
  const said = textOf(await run());
  assert.match(said, /电话/u, "contact data is named in the same answer");
  assert.match(said, /经历/u);
  assert.doesNotMatch(said, /At least|required|active/u);
});

test("an empty selection never makes the library look empty", async () => {
  const { run } = await create({ ...contact, phone: null }, { experiences: [] });
  assert.doesNotMatch(textOf(await run()), /至少一段工作/u, "work-1 is there; only the phone is missing");
  await assert.rejects((await create(contact, { experiences: [] })).run(), /search_experiences/u);
});

test("a complete profile starts the resume as before", async () => {
  const { run, store } = await create(contact);
  const details = (await run()).details as any;
  assert.notEqual(details.status, "missing_prerequisites");
  assert.ok(store.latest());
});

function terminalAfter(results: { details: unknown; toolName?: string }[], cancelled = false) {
  const messages = [
    { role: "toolResult", toolName: "create_resume_workspace", details: { status: "missing_prerequisites", missingContact: ["fullName"] } },
    { role: "user", content: "再试一次" },
    ...results.map((result) => ({ role: "toolResult", toolName: "create_resume_workspace", ...result })),
    { role: "assistant", content: [] },
  ];
  return createRunTerminalForContext({
    agent: { getPendingApprovals: () => [], getMessages: () => messages },
    workspaceStore: { latest: () => undefined }, artifactIdByCandidate: new Map(),
  } as never, cancelled);
}
const missing = { details: { status: "missing_prerequisites", missingContact: ["phone", "contactEmail"] } };

test("the end of such a run carries the missing fields, and only of this run", () => {
  const terminal = terminalAfter([missing]);
  assert.equal(terminal.status, "needs_user_decision");
  assert.deepEqual(terminal.missingContact, ["phone", "contactEmail"]);
  assert.match(terminal.message ?? "", /电话、简历联系邮箱/u);
  assert.equal(terminalAfter([]).missingContact, undefined, "an earlier run does not count");
  assert.equal(terminalAfter([missing, { details: { status: "writing" } }]).missingContact, undefined, "solved within the run");
  assert.equal(terminalAfter([{ details: { status: "missing_prerequisites", missingContact: [] } }]).status, "completed");
  assert.equal(terminalAfter([missing], true).status, "cancelled");
});

registerSfc(["ChatRunTerminal"]);
const { setLocale, translate } = await import("../src/desktop/renderer/src/i18n/locale.js");
const { onOpenProfileDialog } = await import("../src/desktop/renderer/src/profile/open-profile-dialog.js");
after(() => setLocale("zh-CN"));

test("the card opens the profile at the first missing field and can go on afterwards", async () => {
  const opened: unknown[] = [];
  const stop = onOpenProfileDialog((request) => opened.push(request));
  let continued = 0;
  const props = { terminal: terminalAfter([missing]), onContinue: () => { continued += 1; } };
  const card = mountSfc(await loadComponent("ChatRunTerminal"), props);
  const buttons = (root: FakeNode) => root.byTag("button").map((button) => button.text.trim());
  assert.deepEqual(buttons(card.root), ["填写个人信息", "继续完成"]);
  card.root.byTag("button")[0]!.props.onClick();
  card.root.byTag("button")[1]!.props.onClick();
  assert.deepEqual(opened, [{ field: "phone" }]);
  assert.equal(continued, 1);
  card.unmount();
  setLocale("en-US");
  const english = mountSfc(await loadComponent("ChatRunTerminal"), props);
  // The harness leaves $t in templates alone; the catalog is checked for those texts.
  assert.match(english.root.byTag("span")[0]!.text, /^The resume still needs .*: Phone, Resume contact email\./u);
  for (const label of [...buttons(english.root), english.root.byTag("strong")[0]!.text]) {
    assert.doesNotMatch(translate(label), /\p{Script=Han}/u, label);
  }
  english.unmount();
  stop();
});

test("the prompt tells the assistant about the button", () => {
  assert.match(COOLTO_SYSTEM_PROMPT, /missing_prerequisites[^\n]*填写个人信息/u);
});
