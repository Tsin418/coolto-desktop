import assert from "node:assert/strict";
import test from "node:test";
import { ref } from "vue";

import { mountComposable, settle } from "./support/renderer-mount.js";

interface ShortcutEvent {
  key: string; altKey: boolean; shiftKey: boolean; ctrlKey: boolean; metaKey: boolean;
  preventDefault(): void;
}
type KeyListener = (event: ShortcutEvent) => void;
const keyListeners = new Set<KeyListener>();
let openDialogs: Array<{ matches(selector: string): boolean }> = [];
(globalThis as unknown as { window: unknown }).window = {
  addEventListener: (type: string, listener: KeyListener) => {
    if (type === "keydown") keyListeners.add(listener);
  },
  removeEventListener: (type: string, listener: KeyListener) => {
    if (type === "keydown") keyListeners.delete(listener);
  },
};
(globalThis as unknown as { document: unknown }).document = { querySelector: () => null, querySelectorAll: () => openDialogs };

// Renderer modules use bundler resolution; a non-literal specifier keeps them
// out of the Node tsc program while tsx still loads the real composable.
const lifecycleModule = "../src/desktop/renderer/src/app/use-app-lifecycle.js";
const { useAppLifecycle } = (await import(lifecycleModule)) as {
  useAppLifecycle(
    shell: unknown,
    mainWorkspace: unknown,
    firstVisit: unknown,
    onboardingBlocking?: () => boolean,
  ): { settingsDialogOpen: { value: boolean } };
};

let taskNotice: (conversationId: string) => void = () => undefined;
let mailNotice: () => void = () => undefined;
let reminderClick: (target: { applicationId: string; interviewId: string }) => void = () => undefined;

function shell(platform: string, calls: string[]) {
  return {
    user: ref({ id: "u1" }),
    current: ref({ id: "c1" }),
    running: ref(false),
    activeView: ref("chat"),
    agentTaskFocusRequest: ref(),
    browserPageHandoff: ref(),
    desktopApi: { platform, browser: { onAppRequest: () => () => undefined }, fillPad: { onRecorded: () => () => undefined, onShowPage: () => () => undefined, close: async () => undefined }, calendar: {
      onOpenInterview: (listener: typeof reminderClick) => { reminderClick = listener; return () => undefined; },
    }, mailboxes: {
      onOpen: (listener: () => void) => { mailNotice = listener; return () => undefined; },
    }, agentTasks: {
      onOpenConversation: (listener: (id: string) => void) => { taskNotice = listener; return () => undefined; },
    } },
    chatFree: () => true,
    createChat: async () => { calls.push("createChat"); return true; },
    selectChat: async (id: string) => { calls.push(`selectChat ${id}`); return true; },
    showPage: (page: string) => { calls.push(`page ${page}`); },
    showTracker: () => undefined,
    openAgentTask: (taskId: string) => { calls.push(`task ${taskId}`); },
    closeApply: () => { calls.push("apply panel closed"); },
    reportError: (message: string) => { calls.push(message); },
  };
}

function press(key: string, modifiers: { ctrlKey?: boolean; metaKey?: boolean }) {
  let prevented = false;
  const event: ShortcutEvent = {
    key, altKey: false, shiftKey: false, ctrlKey: false, metaKey: false, ...modifiers,
    preventDefault: () => { prevented = true; },
  };
  for (const listener of keyListeners) listener(event);
  return prevented;
}

function mount(platform: string, onboarding: { blocking: boolean }, calls: string[]) {
  return mountComposable(() => useAppLifecycle(
    shell(platform, calls),
    ref(),
    ref(false),
    () => onboarding.blocking,
  ));
}

test("Ctrl+N does not leave the onboarding sample while onboarding blocks the app", async () => {
  const calls: string[] = [];
  const onboarding = { blocking: true };
  const mounted = mount("win32", onboarding, calls);
  try {
    assert.equal(press("n", { ctrlKey: true }), true, "the shortcut fell through to the browser");
    await settle();
    assert.deepEqual(calls, [], "Ctrl+N created a chat during onboarding");
    onboarding.blocking = false;
    press("n", { ctrlKey: true });
    await settle();
    assert.deepEqual(calls, ["createChat", "apply panel closed"], "Ctrl+N stopped working after onboarding");
  } finally { mounted.unmount(); }
});

test("the first steps are asked about only once the app is set up, as their state is made after this part", async () => {
  const states: Array<{ value: boolean }> = [];
  let early = 0;
  let closed = 0;
  const app = shell("win32", []);
  app.desktopApi.fillPad.close = async () => { closed += 1; return undefined; };
  const mounted = mountComposable(() => {
    const result = useAppLifecycle(app, ref(), ref(false), () => {
      if (!states.length) early += 1;
      return states[0]?.value ?? false;
    });
    states.push(ref(false));
    return result;
  });
  try {
    assert.equal(early, 0, "the app asked for a state that does not exist yet");
    states[0]!.value = true;
    await settle();
    assert.equal(closed, 1, "the fill window stays open over the first steps");
  } finally { mounted.unmount(); }
});

test("Cmd+N on macOS respects onboarding the same way", async () => {
  const calls: string[] = [];
  const mounted = mount("darwin", { blocking: true }, calls);
  try {
    press("n", { metaKey: true });
    await settle();
    assert.deepEqual(calls, [], "Cmd+N created a chat during onboarding");
  } finally { mounted.unmount(); }
});

test("the settings shortcut stays available during onboarding, like the account menu", async () => {
  const mounted = mount("win32", { blocking: true }, []);
  try {
    press(",", { ctrlKey: true });
    assert.equal(mounted.result.settingsDialogOpen.value, true);
  } finally { mounted.unmount(); }
});

test("the notification of a waiting task opens the chat it waits in", async () => {
  const calls: string[] = [];
  const mounted = mount("win32", { blocking: false }, calls);
  try {
    taskNotice("chat-7");
    await settle();
    // Like every way to another page, it also closes the apply panel, which would cover the chat.
    assert.deepEqual(calls, ["selectChat chat-7", "apply panel closed"]);
  } finally { mounted.unmount(); }
});

test("the notification about a found mail opens Today, where it is listed", async () => {
  const calls: string[] = [];
  const mounted = mount("win32", { blocking: false }, calls);
  try {
    mailNotice();
    await settle();
    assert.ok(calls.includes("page today"), calls.join(", "));
  } finally { mounted.unmount(); }
});

test("while an answer is written only the chat it belongs to opens, and the user is told", async () => {
  const calls: string[] = [];
  const app = {
    ...shell("win32", calls), activeView: ref("materials"),
    chatFree: () => { calls.push("told why"); return false; },
  };
  const leave = { confirmLeave: () => { calls.push("asked to leave"); return true; } };
  const { result, unmount } = mountComposable(() => useAppLifecycle(app, ref(leave), ref(false))) as unknown as {
    result: { requestChat(open: () => Promise<unknown>, id?: string): void }; unmount(): void;
  };
  try {
    press("n", { ctrlKey: true });
    result.requestChat(async () => calls.push("c2"), "c2");
    await settle();
    assert.deepEqual(calls.splice(0), ["told why", "told why"], "nothing was opened or left");
    result.requestChat(async () => calls.push("c1"), "c1");
    await settle();
    assert.deepEqual(calls, ["asked to leave", "c1", "apply panel closed"]);
  } finally { unmount(); }
});

test("a task started in the settings asks about unsaved changes before its page opens", async () => {
  const calls: string[] = [];
  let stay = true;
  const leave = { confirmLeave: () => { calls.push("asked to leave"); return !stay; } };
  const { result, unmount } = mountComposable(() => useAppLifecycle(shell("win32", calls), ref(leave), ref(false))) as unknown as {
    result: { openTaskFromSettings(id: string): void; guardNavigation(open: () => unknown): void }; unmount(): void;
  };
  try {
    result.openTaskFromSettings("t1");
    await settle();
    assert.deepEqual(calls.splice(0), ["asked to leave"]);
    stay = false;
    result.openTaskFromSettings("t1");
    await settle();
    // The page would open behind the panel, where nobody sees it.
    assert.deepEqual(calls.splice(0), ["asked to leave", "task t1", "apply panel closed"]);
    result.guardNavigation(async () => false);
    await settle();
    assert.deepEqual(calls, ["asked to leave"], "the panel stays when nothing else opened");
  } finally { unmount(); }
});

test("a mail, a shortcut or a task leaves the page alone while the user stays with an open dialog", async () => {
  const dialogs = "../src/desktop/renderer/src/app/leave-dialogs.js";
  const { leavingAsks } = await import(dialogs) as { leavingAsks(ask?: () => Promise<boolean>): void };
  const calls: string[] = [];
  let stay = true;
  const { unmount } = mountComposable(() => useAppLifecycle(shell("win32", calls), ref(), ref(false)));
  leavingAsks(async () => { calls.push("asked about the dialog"); return !stay; });
  try {
    for (const open of [mailNotice, () => press("n", { ctrlKey: true }), () => taskNotice("c2")]) {
      open();
      await settle();
      assert.deepEqual(calls.splice(0), ["asked about the dialog"]);
    }
    stay = false;
    mailNotice();
    await settle();
    assert.deepEqual(calls, ["asked about the dialog", "page today", "apply panel closed"]);
  } finally { leavingAsks(undefined); unmount(); }
});

test("a dialog left behind is gone also when what opens is on the page it belongs to", async () => {
  const { pageTurn } = await import("../src/desktop/renderer/src/app/leave-dialogs.js" as string) as { pageTurn: { value: number } };
  const calls: string[] = [];
  const renaming = ref<unknown>({ mode: "rename" });
  const shown: unknown[] = [];
  const { unmount } = mountComposable(() => useAppLifecycle({
    ...shell("win32", calls), activeView: ref("tracker"), dialog: renaming, showTracker: (context: unknown) => { shown.push(context); },
  }, ref(), ref(false)));
  const open = async (...dialogs: string[]) => {
    openDialogs = dialogs.map((kind) => ({ matches: (selector) => selector.includes(kind) }));
    const before = pageTurn.value;
    reminderClick({ applicationId: "a1", interviewId: "i1" });
    await settle();
    return pageTurn.value - before;
  };
  try {
    assert.equal(await open(), 0, "nothing is open: the page keeps its place");
    assert.equal(await open(".reply-dialog", ".apply-sheet"), 0, "these lie over every page");
    assert.deepEqual(renaming.value, { mode: "rename" });
    assert.equal(await open(".tracker-child-editor"), 1);
    assert.equal(renaming.value, undefined);
    assert.equal(shown.length, 3);
  } finally { openDialogs = []; unmount(); }
});

test("a chat that cannot be opened says so instead of doing nothing", async () => {
  const calls: string[] = [];
  const { result, unmount } = mountComposable(() => useAppLifecycle(shell("win32", calls), ref(), ref(false))) as unknown as {
    result: { requestChat(open: () => Promise<unknown>, id?: string): void }; unmount(): void;
  };
  try {
    result.requestChat(async () => {
      throw new Error("Error invoking remote method 'conversations:get': Error: 对话不存在");
    }, "c2");
    await settle();
    assert.deepEqual(calls, ["对话不存在"]);
  } finally { unmount(); }
});
