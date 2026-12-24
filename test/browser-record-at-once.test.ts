import assert from "node:assert/strict";
import test from "node:test";

const { recordAtOnce } = await import("../src/desktop/renderer/src/browser/record-at-once.js");

const filled = { jdId: "job", companyName: "星河科技", roleName: "后端开发", deliveryMethod: "form_fill" as const };

function api(options: { recorded?: string[]; duplicate?: boolean; fails?: boolean } = {}) {
  const executed: string[] = [];
  return {
    executed,
    list: async () => ({ items: (options.recorded ?? []).map((jdId) => ({ jdId })) }),
    prepareCreate: async () => ({ id: "proposal", duplicate: options.duplicate ? {} : null }),
    executeProposal: async (id: string) => {
      if (options.fails) throw new Error("conflict");
      executed.push(id);
      return { id: "application" };
    },
  };
}

test("a submitted form of a saved job is recorded with the one click", async () => {
  const host = api();
  assert.deepEqual(await recordAtOnce(host as never, { ...filled, jdId: "once" }), { applicationId: "application", name: "星河科技 · 后端开发" });
  assert.deepEqual(host.executed, ["proposal"]);
});

test("what is unsure goes to the form and records nothing", async () => {
  for (const [options, initial] of [
    [{}, { ...filled, jdId: undefined }],
    [{}, { ...filled, companyName: " " }],
    [{ recorded: ["job"] }, filled],
    [{ duplicate: true }, filled],
    [{ fails: true }, filled],
  ] as const) {
    const host = api(options as never);
    assert.equal(await recordAtOnce(host as never, initial as never), undefined);
    assert.deepEqual(host.executed, []);
  }
});

test("a double click records once and both clicks are told the same record", async () => {
  const host = api();
  const input = { ...filled, jdId: "clicked-twice" };
  const [first, second] = await Promise.all([recordAtOnce(host as never, input), recordAtOnce(host as never, input)]);
  assert.deepEqual(second, first);
  assert.ok(first);
  assert.deepEqual(await recordAtOnce(host as never, input), first);
  assert.deepEqual(host.executed, ["proposal"]);
});

test("after a failed save the next click tries again", async () => {
  const input = { ...filled, jdId: "failed-first" };
  assert.equal(await recordAtOnce(api({ fails: true }) as never, input), undefined);
  const host = api();
  assert.ok(await recordAtOnce(host as never, input));
  assert.deepEqual(host.executed, ["proposal"]);
});
