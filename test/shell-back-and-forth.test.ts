import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import test from "node:test";
import { nextTick, ref } from "vue";

import { loadComponent, mountSfc, registerSfc, settle, stub } from "./support/tracker-sfc.js";

// Looking something up on another page and coming back: nothing the user did may be gone, and every
// way there and back has to work.
registerSfc(["ApprovalCard", "DelegationPanel", "FindJobsView", "ShellNotice", "UserAccountMenu", "SidebarPrimaryNavigation"]);
const replacements: Record<string, string> = {
  // As in the window: the next tab is there only when the last one has slid away.
  "SegmentViewTransition.vue": `
    import { defineComponent, h, ref, watch } from "vue";
    export default defineComponent({ props: ["viewKey", "order"], setup(props, { slots }) {
      const shown = ref(props.viewKey);
      watch(() => props.viewKey, (next) => { shown.value = undefined; setTimeout(() => { shown.value = next; }, 40); });
      return () => shown.value ? h("div", { key: shown.value }, slots.default()) : null;
    } });`,
  "JobRepositoryView.vue": `
    import { defineComponent } from "vue";
    export default defineComponent({ setup(_props, { expose }) {
      expose({ addJob: () => { globalThis.addJobOpened = (globalThis.addJobOpened ?? 0) + 1; } });
      return () => null;
    } });`,
};
registerHooks({
  load(url, context, next) {
    const source = replacements[url.slice(url.lastIndexOf("/") + 1)];
    return source ? { format: "module", source, shortCircuit: true } : next(url, context);
  },
});
Object.assign((globalThis as any).window ??= {}, new EventTarget(), {
  addEventListener: () => undefined, removeEventListener: () => undefined,
  coolto: { agent: { onEvent: () => () => undefined }, profile: { get: async () => ({}) } },
});
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const opened = () => (globalThis as any).addJobOpened ?? 0;

test("what was typed on a card that waits is still there after a look at another page", async () => {
  const ApprovalCard = await loadComponent("ApprovalCard");
  const request = (id: string) => ({
    id, actionType: "experience.import", title: "保存经历", description: "", preview: {
      summary: [], profileFields: [
        { field: "fullName", label: "姓名", proposedValue: "陈晓岚", selectedByDefault: true },
        { field: "phone", label: "电话", proposedValue: "1", selectedByDefault: true },
      ] },
  });
  const decided: any[] = [];
  const mount = (id: string) => mountSfc(ApprovalCard, { request: request(id), onDecide: (value: unknown) => decided.push(value) });
  const press = (view: any, text: string) => view.root.byTag("button").find((node: any) => node.text.trim() === text).props.onClick();

  const first = mount("card-1");
  await settle();
  first.root.byTag("input")[1]!.type("张改名");
  press(first, "自定义回答");
  await settle();
  first.root.byTag("textarea")[0]!.type("只要最近三年的");
  await settle();
  first.unmount();

  const again = mount("card-1");
  await settle();
  assert.equal(again.root.byTag("textarea").length, 1, "the open answer field was closed");
  press(again, "提交");
  press(again, "接受并执行");
  assert.deepEqual(decided[0], { type: "custom", text: "只要最近三年的" });
  assert.equal(decided[1].selection.profileFields[0].value, "张改名");
  again.unmount();

  const other = mount("card-2");
  await settle();
  assert.equal(other.root.byTag("textarea").length, 0, "another card starts fresh");
  press(other, "接受并执行");
  assert.equal(decided[2].selection.profileFields[0].value, "陈晓岚");
  other.unmount();
});

test("the change asked for on a task card is kept in the same way", async () => {
  const DelegationPanel = await loadComponent("../agent-tasks/DelegationPanel");
  const mount = () => mountSfc(DelegationPanel, { request: {
    id: "task-1", actionType: "agent_task.provision", title: "t", description: "d", preview: { summary: [] } } });
  const first = mount();
  first.root.byTag("button").find((node) => node.text.trim() === "改一改")!.props.onClick();
  await settle();
  first.root.byTag("textarea")[0]!.type("只看上海");
  await settle();
  first.unmount();
  const again = mount();
  await settle();
  const send = again.root.byTag("button").find((node) => node.text.trim() === "按这个改")!;
  assert.equal(Boolean(send.props.disabled), false);
  again.unmount();
});

test("adding a job from the search opens the form once the list is there", async () => {
  const findJobsTab = ref("search");
  const shell = new Proxy({ findJobsTab, showFindJobs: (tab: string) => { findJobsTab.value = tab; },
    repositoryNavigation: ref({}), repositoryVisit: ref(0) }, {
    get: (target, key) => (target as any)[key] ?? (() => undefined),
  });
  const view = mountSfc(await loadComponent("../find-jobs/FindJobsView"), { shell });
  stub("JobSearchPane").onAddJob();
  await wait(120);
  assert.equal(findJobsTab.value, "mine");
  assert.equal(opened(), 1);

  // Going back before the list came, and to the list later on: nobody asked for the form then.
  findJobsTab.value = "search";
  await wait(120);
  stub("JobSearchPane").onAddJob();
  await nextTick();
  findJobsTab.value = "search";
  await wait(120);
  findJobsTab.value = "mine";
  await wait(120);
  assert.equal(opened(), 1);
  view.unmount();
});

test("the way back from the notice asks about unsaved changes like every other way", async () => {
  const calls: string[] = [];
  const shell = { activeView: ref("materials"), applyingJobId: ref(undefined), chatBusy: ref(true),
    pageError: ref(undefined), showChat: () => calls.push("left at once"), closeApply: () => undefined };
  const { root, unmount } = mountSfc(await loadComponent("../app/ShellNotice"), { shell, onBack: () => calls.push("asked") });
  root.byTag("button").find((node) => node.text.trim() === "回到对话")!.props.onClick();
  assert.deepEqual(calls, ["asked"]);
  const app = readFileSync("src/desktop/renderer/src/App.vue", "utf8");
  assert.match(app, /<ShellNotice :shell="shell" @back="guardNavigation\(showChat\)" \/>/u);
  assert.equal(shell.chatBusy.value, false, "the notice lay over the question");
  unmount();
});

test("what went wrong on a page is said in the language of the window", async () => {
  const { setLocale } = await import(new URL("../src/desktop/renderer/src/i18n/locale.ts", import.meta.url).href);
  setLocale("en-US");
  try {
    const shell = { activeView: ref("materials"), applyingJobId: ref(undefined), chatBusy: ref(false),
      pageError: ref("正在处理上一条消息，请稍候再试。") };
    const { root, unmount } = mountSfc(await loadComponent("../app/ShellNotice"), { shell });
    assert.match(root.text, /Still processing the previous message/u);
    unmount();
  } finally { setLocale("zh-CN"); }
});

test("the guide keeps the way to the personal details closed and says why", async () => {
  const props = { dark: false, open: false, updateState: { phase: "idle" } };
  const UserAccountMenu = await loadComponent("UserAccountMenu");
  const guided = mountSfc(UserAccountMenu, { ...props, locked: true, lockedReason: "完成或退出示例后可用" });
  const row = guided.root.byClass("user-identity")[0]!;
  assert.equal(row.props.disabled, true);
  assert.equal(row.props.title, "完成或退出示例后可用");
  assert.equal(row.props["aria-describedby"], "sidebar-locked-reason");
  guided.unmount();
  const free = mountSfc(UserAccountMenu, props);
  assert.equal(Boolean(free.root.byClass("user-identity")[0]!.props.disabled), false);
  free.unmount();
});

test("the time an answer has taken goes on while another page is open", () => {
  const chat = readFileSync("src/desktop/renderer/src/app/AppChatWorkspace.vue", "utf8");
  const shell = readFileSync("src/desktop/renderer/src/app/use-app-shell.ts", "utf8");
  assert.doesNotMatch(chat, /useStreamingElapsed/u, "the chat page is gone while another one is open");
  assert.match(shell, /useStreamingElapsed\(session\.running\)/u);
});

test("the pages the first screen keeps closed say why, to the pointer and to a screen reader", async () => {
  const nav = mountSfc(await loadComponent("SidebarPrimaryNavigation"),
    { activeView: "chat", generating: false, locked: true, lockedReason: "完成或退出示例后可用" });
  const buttons = nav.root.byTag("button");
  assert.deepEqual(buttons.map((button) => [button.props["aria-describedby"], button.props.title]),
    Array(5).fill(["sidebar-locked-reason", "完成或退出示例后可用"]));
  assert.match(nav.root.text, /完成或退出示例后可用/u);
  nav.unmount();
});
