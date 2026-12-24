import assert from "node:assert/strict";
import test, { afterEach } from "node:test";
import { nextTick } from "vue";

import { noop, openStore } from "./support/tracker-real-store.js";
import { loadComponent, mountSfc, registerSfc, stubs, type FakeNode } from "./support/tracker-sfc.js";

const { ProfileProposalService } = await import("../src/desktop/main/profile/profile-proposal-service.js");
const { ProfileSyncStore } = await import("../src/desktop/main/profile/profile-sync-store.js");

registerSfc(["ProfilePane", "ProfileDialog", "ProfileForm", "ProfileTextField", "ProfileEducation", "ProfileTargetEditor"]);
const host = ((globalThis as any).window ??= {});
const listeners = new Set<() => void>();
const stores: Array<Awaited<ReturnType<typeof openStore>>> = [];
afterEach(() => { for (const store of stores.splice(0)) store.close(); });
let profile: InstanceType<typeof ProfileSyncStore>;
let proposals: InstanceType<typeof ProfileProposalService>;
const api = host.coolto = {
  profile: {
    get: () => profile.getProfileView(),
    prepareUpdate: (changes: any) => proposals.prepareUpdate(structuredClone(changes)),
    executeProposal: (id: string) => proposals.execute(id),
  },
  experiences: { search: async () => ({ items: [
    { id: "e1", title: "本科", organization: "示例大学", role: "计算机科学", startDate: "2018-09", endDate: "2022-06" },
  ] }) },
  data: { onChanged: (listener: () => void) => { listeners.add(listener); return () => listeners.delete(listener); } },
};
const pane = await loadComponent("ProfilePane", "my-materials");
const dialog = await loadComponent("ProfileDialog");
const settle = async () => { for (let turn = 0; turn < 30; turn += 1) { await nextTick(); await new Promise(setImmediate); } };
const button = (root: FakeNode, label: string) => root.byTag("button").find((node) => node.text.trim() === label);
const input = (root: FakeNode, field: string) => root.byTag("input").find((node) => node.props["data-profile-field"] === field)!;

async function open(component: unknown = pane, props: Record<string, unknown> = {}) {
  if (component === pane && !props.again) {
    stores.push(await openStore());
    profile = new ProfileSyncStore("owner", stores.at(-1)!, noop);
    proposals = new ProfileProposalService(profile);
  }
  const mounted = mountSfc(component, component === pane ? {} : { api, ...props });
  await settle();
  const { root } = mounted;
  const type = async (field: string, value: string) => { input(root, field).props.onInput({ target: { value } }); await settle(); };
  const save = async () => { root.byTag("form")[0]!.props.onSubmit({ preventDefault() {} }); await settle(); };
  const press = async (label: string) => {
    assert.ok(button(root, label), `no button "${label}" in: ${root.text}`);
    button(root, label)!.props.onClick({}); await settle();
  };
  return { ...mounted, type, save, press };
}

test("the page saves everything with one press, also without a phone number, and takes it back", async () => {
  const { root, type, save, press, unmount } = await open();
  await type("fullName", "王小明");
  await type("expectedSalary", "25-30K");
  await type("resumeAvoidTerms", "赋能， 抓手");
  const [role, places] = root.byTag("input").filter((node) => /产品经理|最想去/u.test(node.props.placeholder ?? ""));
  role!.props.onInput({ target: { value: "产品经理" } });
  await settle();
  places!.props.onInput({ target: { value: "上海，杭州" } });
  await settle();
  root.byTag("input").find((node) => node.props.type === "checkbox")!.props.onChange();
  await settle();
  await save();
  const saved = await profile.getUserProfile();
  assert.equal(saved.fullName, "王小明");
  assert.equal(saved.expectedSalary, "25-30K");
  assert.deepEqual(saved.resumeAvoidTerms, ["赋能", "抓手"]);
  assert.deepEqual(saved.jobTypes, ["social"]);
  assert.deepEqual(saved.careerTargets!.map(({ role, locations, isPrimary }) => ({ role, locations, isPrimary })),
    [{ role: "产品经理", locations: ["上海", "杭州"], isPrimary: true }]);
  assert.match(root.text, /已保存/u);
  assert.match(root.text, /生成简历前还需要填写/u, "what a resume needs is said, not demanded");

  for (const changed of listeners) changed();
  await settle();
  await press("撤销这次修改");
  const back = await profile.getUserProfile();
  assert.equal(back.fullName, null);
  assert.equal(back.expectedSalary, undefined);
  assert.deepEqual(back.careerTargets, []);
  assert.equal(button(root, "撤销这次修改"), undefined);
  unmount();
});

test("what was typed survives a look at another page and a change made elsewhere", async () => {
  const first = await open();
  await first.type("availability", "两周内");
  first.unmount();
  await proposals.execute((await proposals.prepareUpdate({ currentTitle: "数据分析师" })).id);
  const { root, press, unmount } = await open(pane, { again: true });
  assert.equal(input(root, "availability").props.value, "两周内");
  assert.equal(input(root, "currentTitle").props.value, "数据分析师");
  assert.equal((await profile.getUserProfile()).availability, undefined, "nothing is saved unasked");
  await press("放弃修改");
  assert.equal(input(root, "availability").props.value, "");
  assert.equal(button(root, "放弃修改"), undefined);
  unmount();
  const again = await open(pane, { again: true });
  assert.equal(input(again.root, "availability").props.value, "", "what was given up does not come back");
  again.unmount();
});

test("a wrong value is explained at its field and nothing is saved", async () => {
  const { root, type, save, press, unmount } = await open();
  await type("contactEmail", "not an address");
  await type("expectedSalary", "目前 20K，期望 30K");
  await save();
  assert.match(root.text, /简历联系邮箱格式无效/u);
  assert.equal(input(root, "contactEmail").props["aria-invalid"], true);
  assert.equal(input(root, "contactEmail").focused, 1);
  assert.equal((await profile.getUserProfile()).expectedSalary, undefined);
  assert.match(root.text, /示例大学 · 本科 · 计算机科学/u, "the schools come from the experience library");
  await press("放弃修改");
  unmount();
});

test("filling in the dialog leaves the text waiting on the page alone", async () => {
  const page = await open();
  await page.type("availability", "两周内");
  page.unmount();
  const shown = await open(dialog, { request: { field: "phone" } });
  assert.equal(input(shown.root, "availability")?.props.value ?? "", "", "the dialog shows what is saved");
  await shown.type("currentTitle", "数据分析师");
  shown.unmount();
  const { root, press, unmount } = await open(pane, { again: true });
  assert.equal(input(root, "availability").props.value, "两周内");
  await press("放弃修改");
  unmount();
});

test("the dialog asks for what a resume is missing, saves and closes", async () => {
  (await open()).unmount();
  let closed = 0;
  const { root, type, save, unmount } = await open(dialog, { request: { field: "phone" }, onClose: () => { closed += 1; } });
  assert.equal(input(root, "phone").focused, 1);
  await type("fullName", "王小明");
  await type("contactEmail", "me@example.test");
  await save();
  assert.equal(closed, 0, "the phone is still missing");
  assert.match(root.text, /此项为必填项/u);
  await type("phone", "+852 9123 4567");
  await save();
  assert.equal(closed, 1);
  assert.equal((await profile.getUserProfile()).phone, "+852 9123 4567");
  unmount();
});

test("the way resumes are written is chosen in the same form", async () => {
  const { save, unmount } = await open();
  const select = stubs("DialogSelect").find((item) => item.options.some(({ value }: { value: string }) => value === "action_first"))!;
  select["onUpdate:modelValue"]("action_first");
  await settle();
  await save();
  assert.equal((await profile.getUserProfile()).resumeBulletStyle, "action_first");
  unmount();
});
