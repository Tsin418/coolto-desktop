import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

(globalThis as Record<string, unknown>).__cooltoTrackerElectronStub = { session: {} };
const stubSource = "export const session = globalThis.__cooltoTrackerElectronStub.session;";
const stubUrl = `data:text/javascript,${encodeURIComponent(stubSource)}`;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  if (specifier === "electron") return { url: ${JSON.stringify(stubUrl)}, shortCircuit: true };
  return next(specifier, context);
}`)}`);

const { BrowserDownloadTracker } = await import("../src/desktop/main/browser/browser-download-tracker.js");

class FakeItem extends EventEmitter {
  public savePath = "";
  public cancelled = 0;
  public received = 0;
  public constructor(private readonly name: string) { super(); }
  getFilename(): string { return this.name; }
  getURL(): string { return `https://jobs.example/files/${this.name}?token=secret`; }
  getReceivedBytes(): number { return this.received; }
  getTotalBytes(): number { return 10; }
  setSavePath(path: string): void { this.savePath = path; }
  /** Like Chromium: the partial file is gone, and so is the received size. */
  cancel(): void { this.cancelled += 1; this.received = 0; this.emit("done", {}, "cancelled"); }
}

async function folder(t: { after(fn: () => Promise<void>): void }) {
  const root = await mkdtemp(join(tmpdir(), "coolto-download-crash-"));
  t.after(() => rm(root, { recursive: true, force: true, maxRetries: 5 }));
  const journal = join(root, "browser-downloads.json");
  const open = () => {
    const session = new EventEmitter();
    const instance = new BrowserDownloadTracker(() => session as never, root, undefined, journal);
    const start = async (name: string, written?: string): Promise<FakeItem> => {
      const item = new FakeItem(name);
      session.emit("will-download", {}, item);
      if (written !== undefined) {
        await writeFile(item.savePath, written);
        item.received = written.length;
        item.emit("updated", {}, "progressing");
      }
      return item;
    };
    return { instance, start };
  };
  return { journal, open, root };
}

test("a running download can be cancelled, and only a running one", async (t) => {
  const { open } = await folder(t);
  const { instance, start } = open();
  const item = await start("handbook.zip", "1234");
  const id = instance.snapshot()[0]!.id;
  assert.equal(instance.cancel("unknown"), false);
  assert.equal(instance.cancel(id), true);
  assert.equal(item.cancelled, 1);
  assert.equal(instance.snapshot()[0]!.status, "cancelled");
  assert.equal(instance.snapshot()[0]!.receivedBytes, 4, "it says how far it was, not 0%");
  assert.equal((await instance.waitFor("handbook", 200)).status, "cancelled");
  assert.equal(instance.cancel(id), false, "nothing is left to cancel");
  assert.equal(item.cancelled, 1);
  const finished = await start("offer.pdf", "0123456789");
  finished.emit("done", {}, "completed");
  assert.equal(instance.cancel(instance.snapshot()
    .find((entry) => entry.filename === "offer.pdf")!.id), false);
  instance.dispose();
});

test("removing an interrupted download also stops it, so its partial file goes", async (t) => {
  const { open } = await folder(t);
  const { instance, start } = open();
  const item = await start("handbook.zip", "1234");
  item.emit("updated", {}, "interrupted");
  instance.dismiss(instance.snapshot()[0]!.id);
  assert.equal(item.cancelled, 1);
  assert.deepEqual(instance.snapshot(), []);
  instance.dispose();
});

test("a download cut off by a crash is reported and its partial file removed", async (t) => {
  const { journal, open } = await folder(t);
  const cut = await open().start("handbook.pdf", "1234"); // The app is killed here: no "done".
  assert.equal(existsSync(cut.savePath), true);
  assert.doesNotMatch(await readFile(journal, "utf8"), /token|secret/u);

  const { instance } = open();
  assert.equal(existsSync(cut.savePath), false, "a partial PDF must not look like a finished one");
  const [view] = instance.snapshot();
  assert.equal(view?.filename, "handbook.pdf");
  assert.equal(view?.status, "interrupted");
  assert.equal(view?.sourceOrigin, "https://jobs.example");
  assert.equal(instance.savedPath(view!.id), null);
  assert.equal(existsSync(journal), false);
  instance.dispose();
  assert.deepEqual(open().instance.snapshot(), [], "reported once");
});

test("a download that quitting the app stopped is reported at the next start", async (t) => {
  const { open } = await folder(t);
  const cut = await open().start("handbook.pdf", "1234");
  await rm(cut.savePath); // Chromium removes the partial file and reports "cancelled" on quit.
  cut.emit("done", {}, "cancelled");
  const { instance } = open();
  assert.deepEqual(instance.snapshot().map((entry) => [entry.filename, entry.status, entry.totalBytes]),
    [["handbook.pdf", "interrupted", 0]], "how far it was is not known, so no 0% is shown");
  instance.dispose();
});

test("a file that took the name since then is never removed", async (t) => {
  const { open } = await folder(t);
  const cut = await open().start("handbook.pdf", "1234");
  await rm(cut.savePath);
  await writeFile(join(cut.savePath, "..", "keeps-the-file-id-busy"), "x");
  await writeFile(cut.savePath, "the user's own copy");
  const { instance } = open();
  assert.equal(await readFile(cut.savePath, "utf8"), "the user's own copy");
  assert.equal(instance.snapshot()[0]?.status, "interrupted");
  instance.dispose();
});

test("a download that was complete when the app ended keeps its file", async (t) => {
  const { open } = await folder(t);
  const cut = await open().start("offer.pdf", "0123456789");
  const { instance } = open();
  assert.equal(existsSync(cut.savePath), true);
  const [view] = instance.snapshot();
  assert.equal(view?.status, "completed");
  assert.equal(instance.savedPath(view!.id), cut.savePath);
  instance.dispose();
});

test("finished and cancelled downloads leave no note, and a damaged note is ignored", async (t) => {
  const { journal, open } = await folder(t);
  const { instance, start } = open();
  (await start("a.pdf", "1")).emit("done", {}, "completed");
  instance.cancel(instance.snapshot()[0]!.id);
  await start("b.pdf", "1");
  instance.cancel(instance.snapshot().find((entry) => entry.filename === "b.pdf")!.id);
  assert.equal(existsSync(journal), false);
  await writeFile(journal, "{ not json");
  assert.deepEqual(open().instance.snapshot(), []);
  instance.dispose();
});

test("clearing the data on this computer forgets every download and stops a running one", async (t) => {
  const { journal, open } = await folder(t);
  const { forgetBrowserDownloads } = await import("../src/desktop/main/browser/browser-session.js");
  const { instance, start } = open();
  const finished = await start("offer.pdf", "0123456789");
  finished.emit("done", {}, "completed");
  const running = await start("handbook.zip", "1234");
  // Closing the browser window may stop one before, which looks like quitting the app.
  (await start("notes.zip", "12")).emit("done", {}, "cancelled");
  const ids = instance.snapshot().map(({ id }) => id);
  assert.match(await readFile(journal, "utf8"), /handbook\.zip/u);
  forgetBrowserDownloads();
  assert.equal(running.cancelled, 1);
  assert.equal(finished.cancelled, 0);
  assert.equal(existsSync(finished.savePath), true, "the user's own files stay");
  assert.equal(existsSync(journal), false, "no name, address or folder of a download is left");
  assert.deepEqual(instance.snapshot(), []);
  assert.deepEqual(ids.map((id) => instance.savedPath(id)), [null, null, null]);
  await assert.rejects(instance.waitFor("offer", 50, undefined, 0), /超时/u);
  instance.dispose();
  assert.deepEqual(open().instance.snapshot(), []);
});
