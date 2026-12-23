import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

interface PageReading {
  pageProblem(event: { method: string; params: unknown }): string | undefined;
  foreignChinese(shown: string, own: string): string[];
  countDifferences(before: Record<string, number>, after: Record<string, number>): string[];
  nextMinute(now: Date): Date;
  localMinute(date: Date): string;
}
const { countDifferences, foreignChinese, localMinute, nextMinute, pageProblem } =
  await import(new URL("../scripts/support/packaged-checks/page-reading.mjs", import.meta.url).href) as PageReading;

test("a wait of the packaged check outlasts a page that is slow to answer, and nothing else", async (context) => {
  const { pageActions } = await import(new URL("../scripts/support/packaged-page.mjs", import.meta.url).href) as {
    pageActions(session: { send(method: string): Promise<unknown> }): {
      until(what: string, expression: string, timeoutMs?: number): Promise<unknown>;
    };
  };
  const warnings = context.mock.method(console, "warn", () => undefined);
  const slow = new Error("CDP request timed out: Runtime.evaluate");
  let asked = 0;
  const page = (answer: (count: number) => unknown) => pageActions({ send: async () => {
    asked += 1;
    const value = answer(asked);
    if (value instanceof Error) throw value;
    return { result: { value } };
  } });

  assert.equal(await page((count) => count === 1 ? slow : "ready").until("the resume", "x"), "ready");
  assert.equal(asked, 2);
  assert.match(String(warnings.mock.calls[0]?.arguments[0]), /slow page.*the resume/u);

  await assert.rejects(page(() => slow).until("the resume", "x", 300), /Waited 0\.3s for: the resume/u);
  await assert.rejects(page(() => new Error("TypeError: x is undefined")).until("the resume", "x"), /TypeError/u);
});

test("errors in the page are kept, and ordinary messages are not", () => {
  const log = (type: string, ...values: unknown[]) =>
    pageProblem({ method: "Runtime.consoleAPICalled", params: { type, args: values.map((value) => ({ value })) } });
  assert.equal(log("error", "Save failed", 3), "console.error: Save failed 3");
  assert.equal(log("warning", "Slow"), undefined);
  assert.equal(log("log", "Ready"), undefined);
  assert.equal(pageProblem({
    method: "Runtime.exceptionThrown",
    params: { exceptionDetails: { text: "Uncaught", exception: { description: "TypeError: x is undefined" } } },
  }), "exception: TypeError: x is undefined");
  assert.equal(pageProblem({
    method: "Runtime.exceptionThrown", params: { exceptionDetails: { text: "Uncaught (in promise)" } },
  }), "exception: Uncaught (in promise)");
  const entry = (level: string) => pageProblem({
    method: "Log.entryAdded", params: { entry: { level, source: "security", text: "Refused to load", url: "https://example.com/a.js" } },
  });
  assert.equal(entry("error"), "security: Refused to load https://example.com/a.js");
  assert.equal(entry("info"), undefined);
  assert.equal(pageProblem({ method: "Page.loadEventFired", params: {} }), undefined);
});

test("Chinese the user did not write is found once, next to the user's own words", () => {
  const own = "后端开发工程师，星河科技（虚构）";
  assert.deepEqual(foreignChinese("Applied: 后端开发工程师 at 星河科技\nSaved", own), []);
  assert.deepEqual(foreignChinese("Jobs 已保存 · 后端开发工程师 · 已保存 · 3 份", own), ["已保存", "份"]);
  assert.deepEqual(foreignChinese("No Chinese here", ""), []);
});

test("a restored workspace is compared kind by kind", () => {
  assert.deepEqual(countDifferences({ jobs: 3, materials: 1 }, { jobs: 3, materials: 1 }), []);
  assert.deepEqual(countDifferences({ jobs: 3, materials: 1 }, { jobs: 2 }), ["jobs: 3 -> 2", "materials: 1 -> 0"]);
  assert.deepEqual(countDifferences({}, { notes: 1 }), ["notes: 0 -> 1"]);
});

test("a reminder is set for a full minute that leaves time to save it", () => {
  for (const [now, next] of [
    ["2026-12-23T03:00:00.000Z", "2026-12-23T03:01:00.000Z"],
    ["2026-12-23T03:00:30.000Z", "2026-12-23T03:01:00.000Z"],
    ["2026-12-23T03:00:31.000Z", "2026-12-23T03:02:00.000Z"],
    ["2026-12-31T23:59:59.000Z", "2027-01-01T00:01:00.000Z"],
  ]) assert.equal(nextMinute(new Date(now!)).toISOString(), next);
  // The field takes the time of this computer, whatever its zone is.
  const date = new Date(2026, 0, 5, 7, 9);
  assert.equal(localMinute(date), "2026-01-05T07:09");
  assert.equal(new Date(localMinute(date)).getTime(), date.getTime());
});

test("a first start without the key on disk fails the packaged check on Windows", async (context) => {
  const { firstStartKey } = await import(new URL("../scripts/support/packaged-checks/start.mjs", import.meta.url).href) as {
    firstStartKey(profile: string, elapsedMs: number, platform: string): Promise<string>;
  };
  const profile = await mkdtemp(join(tmpdir(), "coolto-first-key-"));
  context.after(() => rm(profile, { recursive: true, force: true }));
  await assert.rejects(firstStartKey(profile, 2_000, "win32"), /not on disk/u);
  await writeFile(join(profile, "Local State"), "{}");
  await assert.rejects(firstStartKey(profile, 2_000, "win32"), /not on disk/u);
  await writeFile(join(profile, "Local State"), JSON.stringify({ os_crypt: { encrypted_key: "abc" } }));
  assert.equal(await firstStartKey(profile, 2_000, "win32"), "key on disk after 2.0 s");
  assert.match(await firstStartKey(profile, 12_000, "win32"), /only seen after 12\.0 s/u);
  assert.match(await firstStartKey(profile, 2_000, "darwin"), /keychain/u);
});
