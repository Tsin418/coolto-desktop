import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { nextTick } from "vue";

import { FakeNode, loadComponent, mountSfc, registerSfc, settle } from "./support/tracker-sfc.js";

registerSfc(["SettingsDialog", "SettingsDialogNav", "GeneralSettings"]);
const updates = { onStateChange: () => () => undefined, getState: async () => ({ phase: "idle", currentVersion: "9.8.7" }) };
Object.assign(FakeNode.prototype, { querySelector: () => null });
Object.assign(globalThis as any, { window: Object.assign(new EventTarget(), { coolto: { updates } }) });
const api = { platform: "win32", updates, window: {
  desktopPrefs: async () => ({ alwaysOnTop: false, closeToTray: true }),
} };

async function open(props: Record<string, unknown> = {}) {
  const view = mountSfc(await loadComponent("SettingsDialog"), { api, conversationId: "c-1", dark: false, ...props });
  await settle();
  const nav = view.root.find((node) => Boolean(node.props["data-settings-nav"]));
  return { ...view, nav, active: () => nav.find((node) => node.props["aria-current"] === "page")!.props["data-settings-nav"] };
}

test("the settings open at the model service and have five sections, each with something to set", async () => {
  const { nav, active, unmount } = await open();
  assert.deepEqual(nav.map((node) => node.props["data-settings-nav"]), ["ai", "connections", "general", "privacy", "help"]);
  assert.equal(active(), "ai");
  unmount();
});

test("the general section changes the appearance and leads to the background tasks", async () => {
  const events: string[] = [];
  const { root, nav, unmount } = await open({
    onToggleTheme: () => events.push("theme"), onOpenAgentTasks: () => events.push("tasks"),
  });
  nav.find((node) => node.props["data-settings-nav"] === "general")!.props.onClick();
  await nextTick();
  await settle();
  const button = (id: string) => root.find((node) => node.props["data-testid"] === id)[0]!;
  assert.equal(button("theme-light").props["aria-pressed"], true);
  button("theme-light").props.onClick();
  assert.deepEqual(events, [], "choosing what is chosen changes nothing");
  button("theme-dark").props.onClick();
  button("settings-open-tasks").props.onClick();
  assert.deepEqual(events, ["theme", "tasks"]);
  assert.match(root.text, /9\.8\.7/u);
  unmount();
});

test("the guide keeps the background tasks closed and says why", async () => {
  const { root, nav, unmount } = await open({ guided: true });
  nav.find((node) => node.props["data-settings-nav"] === "general")!.props.onClick();
  await nextTick();
  const button = root.find((node) => node.props["data-testid"] === "settings-open-tasks")[0]!;
  assert.equal(button.props.disabled, true);
  assert.equal(button.props.title, "完成或跳过引导后就能打开");
  unmount();
});

test("the close question points at the section that holds the switch", () => {
  const dialog = readFileSync("src/desktop/main/window-close-dialogs.ts", "utf8");
  const general = readFileSync("src/desktop/renderer/src/components/GeneralSettings.vue", "utf8");
  assert.match(dialog, /设置 → 通用/u);
  assert.match(general, /<WindowSettings/u);
});
