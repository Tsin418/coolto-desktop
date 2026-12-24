import assert from "node:assert/strict";
import test, { afterEach } from "node:test";
import { nextTick } from "vue";

import { noop, openStore } from "./support/tracker-real-store.js";
import { loadComponent, mountSfc, registerSfc, type FakeNode } from "./support/tracker-sfc.js";

const { ProfileProposalService } = await import("../src/desktop/main/profile/profile-proposal-service.js");
const { ProfileSyncStore } = await import("../src/desktop/main/profile/profile-sync-store.js");

registerSfc(["ProfilePane", "ProfileForm", "ProfileTextField", "ProfileEducation", "ProfileTargetEditor"]);
const { OpenForms } = await import("../src/desktop/renderer/src/app/open-forms.js");
const host = ((globalThis as any).window ??= {});
const listeners = new Set<() => void>();
const stores: Array<Awaited<ReturnType<typeof openStore>>> = [];
afterEach(() => { for (const store of stores.splice(0)) store.close(); });
let profile: InstanceType<typeof ProfileSyncStore>;
let proposals: InstanceType<typeof ProfileProposalService>;
let reading: Promise<void> | undefined;
host.coolto = {
  profile: {
    get: async () => { await reading; return profile.getProfileView(); },
    prepareUpdate: (changes: any) => proposals.prepareUpdate(structuredClone(changes)),
    executeProposal: (id: string) => proposals.execute(id),
  },
  experiences: { search: async () => ({ items: [] }) },
  data: { onChanged: (listener: () => void) => { listeners.add(listener); return () => listeners.delete(listener); } },
};
const pane = await loadComponent("ProfilePane", "my-materials");
const settle = async () => { for (let turn = 0; turn < 30; turn += 1) { await nextTick(); await new Promise(setImmediate); } };
const changed = async () => { for (const listener of listeners) listener(); await settle(); };
const button = (root: FakeNode, label: string) => root.byTag("button")
  .find((node) => node.text.trim() === label || node.props["aria-label"] === label);
const input = (root: FakeNode, field: string) => root.byTag("input").find((node) => node.props["data-profile-field"] === field)!;
const targetInputs = (root: FakeNode, placeholder: RegExp) =>
  root.byTag("input").filter((node) => placeholder.test(node.props.placeholder ?? ""));

async function open(again = false) {
  if (!again) {
    stores.push(await openStore());
    profile = new ProfileSyncStore("owner", stores.at(-1)!, noop);
    proposals = new ProfileProposalService(profile);
  }
  const mounted = mountSfc(pane);
  await settle();
  const { root } = mounted;
  const typeIn = async (node: FakeNode, value: string) => { node.props.onInput({ target: { value } }); await settle(); };
  return {
    ...mounted, typeIn, type: (field: string, value: string) => typeIn(input(root, field), value),
    save: async () => { root.byTag("form")[0]!.props.onSubmit({ preventDefault() {} }); await settle(); },
    press: async (label: string) => {
      assert.ok(button(root, label), `no button "${label}" in: ${root.text}`);
      button(root, label)!.props.onClick({}); await settle();
    },
  };
}

test("something saved in the background does not take the field away while the user types", async () => {
  const { root, type, press, unmount } = await open();
  await type("fullName", "王小");
  let done!: () => void;
  reading = new Promise((resolve) => { done = resolve; });
  await changed();
  assert.equal(input(root, "fullName").props.disabled, false, "a disabled field loses the cursor");
  assert.doesNotMatch(root.text, /正在保存/u);
  await type("fullName", "王小明");
  done(); reading = undefined;
  await settle();
  assert.equal(input(root, "fullName").props.value, "王小明");
  await press("放弃修改");
  unmount();
});

test("quitting asks about what was typed, also after leaving and coming back to the page", async () => {
  const titles = () => new OpenForms().titles();
  const first = await open();
  assert.deepEqual(titles(), []);
  await first.type("availability", "两周内");
  assert.deepEqual(titles(), ["个人信息"]);
  first.unmount();
  assert.deepEqual(titles(), ["个人信息"]);
  const second = await open(true);
  assert.deepEqual(titles(), ["个人信息"]);
  await second.save();
  assert.deepEqual(titles(), []);
  second.unmount();
});

test("a quick look at the page that ends before it was read keeps the text too", async () => {
  const first = await open();
  await first.type("availability", "两周内");
  first.unmount();
  let done!: () => void;
  reading = new Promise((resolve) => { done = resolve; });
  mountSfc(pane).unmount();
  done(); reading = undefined;
  await settle();
  const last = await open(true);
  assert.equal(input(last.root, "availability").props.value, "两周内");
  await last.press("放弃修改");
  last.unmount();
  assert.deepEqual(new OpenForms().titles(), []);
});

test("without the main direction the next one takes its place", async () => {
  const { root, typeIn, press, save, unmount } = await open();
  await typeIn(targetInputs(root, /产品经理/u)[0]!, "产品经理");
  await press("再加一个方向");
  await typeIn(targetInputs(root, /产品经理/u)[1]!, "数据分析师");
  await press("删除目标 产品经理");
  await save();
  assert.deepEqual((await profile.getUserProfile()).careerTargets.map(({ role, isPrimary }) => [role, isPrimary]), [["数据分析师", true]]);
  // Emptied instead of deleted.
  await press("再加一个方向");
  await typeIn(targetInputs(root, /产品经理/u)[1]!, "运营");
  await typeIn(targetInputs(root, /产品经理/u)[0]!, "");
  await save();
  assert.deepEqual((await profile.getUserProfile()).careerTargets.map(({ role, isPrimary }) => [role, isPrimary]), [["运营", true]]);
  unmount();
});

test("directions that cannot be saved are explained in the words of the page", async () => {
  const { root, typeIn, press, save, unmount } = await open();
  const cities = (index: number) => targetInputs(root, /最想去/u)[index]!;
  await typeIn(cities(0), Array.from({ length: 21 }, (_, index) => `城市${index}`).join("，"));
  await save();
  assert.match(root.text, /城市和行业各最多 20 个/u);
  assert.doesNotMatch(root.text, /careerTargets/u);
  await typeIn(cities(0), "上海，北京");
  await press("再加一个方向");
  await typeIn(cities(1), "北京，上海");
  await save();
  assert.match(root.text, /求职目标不能重复/u, "the same places in another order are the same direction");
  assert.doesNotMatch(root.text, /careerTargets/u);
  await press("放弃修改");
  unmount();
});
