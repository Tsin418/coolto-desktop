import assert from "node:assert/strict";
import test from "node:test";
import { nextTick } from "vue";

import { backgroundTaskState } from "../src/desktop/renderer/src/agent-tasks/background-task-state.js";
import { loadComponent, mountSfc, registerSfc } from "./support/tracker-sfc.js";
import type { AgentTaskView } from "../src/desktop/shared/types.js";

registerSfc(["Sidebar", "SidebarPrimaryNavigation"]);
Object.assign(globalThis as any, { window: Object.assign(new EventTarget(), { coolto: {} }) });

const task = (id: string, status: AgentTaskView["status"], waitingReason: string | null = null) =>
  ({ id, status, waitingReason }) as AgentTaskView;

test("the sidebar speaks of a task only while it works or waits for the user", () => {
  assert.equal(backgroundTaskState([]), undefined);
  assert.equal(backgroundTaskState([
    task("done", "completed"), task("paused", "paused"), task("asleep", "waiting", "timer"),
    task("mail", "waiting", "external_event"),
  ]), undefined, "nothing here needs a look");
  assert.deepEqual(backgroundTaskState([task("a", "running"), task("b", "queued")]),
    { kind: "running", count: 2, taskId: "a" });
  assert.deepEqual(backgroundTaskState([
    task("a", "running"), task("b", "waiting", "approval"), task("c", "awaiting_consent"),
    task("d", "waiting", "takeover"), task("e", "waiting", "answer"),
  ]), { kind: "waiting", count: 4, taskId: "b" });
});

test("while an answer is written every page opens, and another chat asks the shell first", async () => {
  const emitted: string[] = [];
  const conversations = ["open", "other"].map((id) => ({
    id, title: id, createdAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-01T00:00:00.000Z", messageCount: 1,
  }));
  const props = {
    conversations, currentId: "open", dark: false, activeView: "tracker", generating: true,
    updateState: { phase: "idle", currentVersion: "1.0.0" },
    onSelect: (id: string) => emitted.push(id),
  };
  const { root, unmount } = mountSfc(await loadComponent("Sidebar"), props);
  const [running, other] = root.byClass("conversation-row");
  assert.match(running!.text, /正在回答/u);
  assert.equal(running!.props["aria-disabled"], false);
  running!.props.onClick();
  other!.props.onClick();
  // The shell answers with the reason; a click without any answer looked like a broken row.
  assert.deepEqual(emitted, ["open", "other"]);
  assert.equal(other!.props["aria-disabled"], true);
  assert.match(String(other!.props.title), /完成或停止后再换对话/u);

  // Deleting the chat that is being answered did nothing at all.
  const remove = async (row: number) => {
    root.byClass("conversation-more")[row]!.props.onClick({ stopPropagation: () => undefined });
    await nextTick();
    return root.byClass("danger-text")[0]!;
  };
  const answered = await remove(0);
  assert.equal(answered.props.disabled, true);
  assert.match(String(answered.props.title), /完成或停止后再删除/u);
  assert.equal(Boolean((await remove(1)).props.disabled), false);

  const pages = mountSfc(await loadComponent("SidebarPrimaryNavigation"), {
    activeView: "today", generating: true, onCreate: () => emitted.push("new"), onOpen: (view: string) => emitted.push(view),
  });
  const buttons = pages.root.byTag("button");
  assert.deepEqual(buttons.map((button) => Boolean(button.props["aria-disabled"])), [true, false, false, false, false]);
  assert.match(String(buttons[0]!.props.title), /回答还没写完/u);
  for (const button of buttons) button.props.onClick();
  assert.deepEqual(emitted.slice(2), ["new", "today", "find_jobs", "tracker", "materials"]);
  assert.equal(buttons.filter((button) => button.props["aria-current"] === "page").length, 1);
  pages.unmount();
  unmount();
});
