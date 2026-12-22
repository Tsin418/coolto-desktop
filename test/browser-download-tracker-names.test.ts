import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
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
  public constructor(private readonly name: string) { super(); }
  getFilename(): string { return this.name; }
  getURL(): string { return `https://jobs.example/${this.name}`; }
  getReceivedBytes(): number { return 0; }
  getTotalBytes(): number { return 10; }
  setSavePath(path: string): void { this.savePath = path; }
}

async function tracker(t: { after(fn: () => Promise<void>): void }) {
  const root = await mkdtemp(join(tmpdir(), "coolto-download-names-"));
  const session = new EventEmitter();
  const instance = new BrowserDownloadTracker(() => session as never, root);
  t.after(async () => {
    instance.dispose();
    await rm(root, { recursive: true, force: true, maxRetries: 5 });
  });
  const start = (name: string): FakeItem => {
    const item = new FakeItem(name);
    session.emit("will-download", {}, item);
    return item;
  };
  return { start, instance };
}

test("downloads in flight whose names differ only in case get separate files", async (t) => {
  const { start } = await tracker(t);
  const first = start("Report.pdf");
  const second = start("report.pdf");
  const third = start("REPORT.PDF");
  const paths = [first, second, third].map((item) => item.savePath.toLowerCase());
  assert.equal(new Set(paths).size, 3, paths.join(" | "));
});

test("a finished download releases its name, whatever its case", async (t) => {
  const { start } = await tracker(t);
  const first = start("Offer.pdf");
  first.emit("done", {}, "cancelled");
  const again = start("offer.pdf");
  assert.equal(again.savePath.toLowerCase(), first.savePath.toLowerCase());
});

test("composed and decomposed accents count as the same in-flight name", async (t) => {
  const { start } = await tracker(t);
  const composed = start("R\u00e9sum\u00e9.pdf");
  const decomposed = start("Re\u0301sume\u0301.pdf");
  assert.notEqual(composed.savePath.normalize("NFC"), decomposed.savePath.normalize("NFC"));
});

test("a resumable interruption is reported to waiters without a done event", async (t) => {
  const { start, instance } = await tracker(t);
  const item = start("Offer Letter.pdf");
  const waited = instance.waitFor("Offer", 2_000);
  item.emit("updated", {}, "progressing");
  item.emit("updated", {}, "interrupted");
  item.emit("updated", {}, "interrupted");
  const result = await waited;
  assert.equal(result.status, "interrupted");
  // The name stays reserved while Chromium may still resume the item.
  assert.notEqual(start("offer letter.pdf").savePath.toLowerCase(), item.savePath.toLowerCase());
  item.emit("done", {}, "completed");
  assert.equal((await instance.waitFor("Offer", 500)).status, "completed");
});

test("only a finished download can be shown in its folder, and its path stays in the host", async (t) => {
  const { start, instance } = await tracker(t);
  const item = start("Offer.pdf");
  const id = instance.snapshot()[0]!.id;
  assert.equal(instance.savedPath(id), null);
  item.emit("done", {}, "completed");
  assert.equal(instance.savedPath(id), item.savePath);
  assert.equal(JSON.stringify(instance.snapshot()).includes("coolto-download-names-"), false);
  assert.equal(instance.savedPath("unknown"), null);
  instance.dismiss(id);
  assert.equal(instance.savedPath(id), null);
});
