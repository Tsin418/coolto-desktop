import assert from "node:assert/strict";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { registerClearLocalDataIpc, type ClearLocalIpcInput } from "../src/desktop/main/clear-local-data.js";
import { UnfinishedChange } from "../src/desktop/main/privacy/unfinished-change.js";
import { loadComponent, mountSfc, registerSfc, settle } from "./support/tracker-sfc.js";

// A crash in the middle of a restore left some kinds of data missing, one in the middle of
// "clear local data" left some on the disk. The next start said nothing about either.
registerSfc(["UnfinishedChangeNotice"]);

async function folder(t: { after(fn: () => Promise<void>): void }) {
  const root = await mkdtemp(join(tmpdir(), "coolto-unfinished-"));
  t.after(() => rm(root, { recursive: true, force: true, maxRetries: 5 }));
  return { root, nextStart: () => new UnfinishedChange(root) };
}

test("only a change that never ended is reported at the next start, until the user dismisses it", async (t) => {
  const { root, nextStart } = await folder(t);
  assert.equal(await nextStart().read(), null);
  let end = (): void => undefined;
  const running = nextStart().during("restore", () => new Promise<void>((resolve) => { end = resolve; }));
  while (!(await readdir(root)).length) await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(await nextStart().read(), "restore");
  assert.equal(await nextStart().read(), "restore", "a second crash does not lose it");
  end();
  await running;
  assert.deepEqual(await readdir(root), [], "a finished one leaves nothing");
  await assert.rejects(nextStart().during("clear", async () => { throw new Error("locked"); }), /locked/u);
  assert.equal(await nextStart().read(), null, "the page has reported the failure itself");
  await writeFile(join(root, "unfinished-change.json"), JSON.stringify({ kind: "clear" }));
  assert.equal(await nextStart().read(), "clear");
  await nextStart().dismiss();
  assert.equal(await nextStart().read(), null);
  await writeFile(join(root, "unfinished-change.json"), "{\"kind\":\"format-disk\"}");
  assert.equal(await nextStart().read(), null, "an unknown note is ignored");
});

// The second click was refused, and took the note of the restore that was still writing.
test("a second attempt that is refused does not take the note of the first", async (t) => {
  const { root, nextStart } = await folder(t);
  const change = nextStart();
  let end = (): void => undefined;
  const running = change.during("restore", () => new Promise<void>((resolve) => { end = resolve; }));
  while (!(await readdir(root)).length) await new Promise((resolve) => setTimeout(resolve, 5));
  await assert.rejects(change.during("restore", async () => { throw new Error("busy"); }), /busy/u);
  await change.dismiss();
  assert.equal(await nextStart().read(), "restore");
  end();
  await running;
  assert.deepEqual(await readdir(root), []);
});

test("clearing local data keeps the note until the last step", async (t) => {
  const { root, nextStart } = await folder(t);
  const seen: unknown[] = [];
  const look = async (): Promise<void> => { seen.push(await nextStart().read()); };
  let run!: () => Promise<{ status: string }>;
  registerClearLocalDataIpc({ handle: (_name: string, handler: typeof run) => { run = handler; } } as never, {
    services: () => undefined, unfinished: nextStart(), quiesce: look, clearSync: look, clearBrowser: look,
    clearRendererStorage: look, clearCredentials: look, closeWorkspace: look,
  } as ClearLocalIpcInput);
  assert.equal((await run()).status, "cleared");
  assert.deepEqual(seen, Array.from({ length: 6 }, () => "clear"));
  assert.deepEqual(await readdir(root), []);
});

test("the notice names what is left to do and goes away for good", async () => {
  const component = await loadComponent("../app/UnfinishedChangeNotice");
  let dismissed = 0;
  const shown = async (kind: string | null) => {
    const recovery = { unfinished: async () => kind, dismissUnfinished: async () => { dismissed += 1; } };
    const view = mountSfc(component, { api: { data: { recovery } } });
    await settle();
    return view;
  };
  assert.equal((await shown(null)).root.text.trim(), "");
  assert.match((await shown("restore")).root.text, /没有恢复完[\s\S]*再恢复一次/u);
  const clear = await shown("clear");
  assert.match(clear.root.text, /没有清除完[\s\S]*再清除一次/u);
  clear.root.find((node) => node.tag === "button" && node.text === "知道了")[0]!.props.onClick();
  await settle();
  assert.equal(clear.root.text.trim(), "");
  assert.equal(dismissed, 1);
});
