import assert from "node:assert/strict";
import test from "node:test";

import type { DesktopApi, JobBoardView } from "../src/desktop/shared/types.js";
import { useJobSources } from "../src/desktop/renderer/src/agent-tasks/use-job-sources.js";
import { boardAddress } from "../src/job-search/boards/board-address.js";

test("a company's job page is accepted as the source and names its system itself", () => {
  for (const [value, provider, key] of [
    ["https://boards.greenhouse.io/acme", "greenhouse", "acme"],
    ["job-boards.greenhouse.io/Acme/jobs/4012345?gh_src=x", "greenhouse", "acme"],
    ["https://boards.greenhouse.io/embed/job_board?for=acme", "greenhouse", "acme"],
    ["https://boards-api.greenhouse.io/v1/boards/acme/jobs", "greenhouse", "acme"],
    ["https://jobs.lever.co/acme-labs/0f1c", "lever", "acme-labs"],
  ] as const) {
    assert.deepEqual(boardAddress(value), { provider, sourceKey: key }, value);
  }
});

test("other sites are refused, not guessed", () => {
  for (const value of ["", "https://www.linkedin.com/company/acme", "https://boards.greenhouse.io/",
    "https://boards.greenhouse.io.evil.test/acme", "两个 词", "acme"]) {
    assert.equal(boardAddress(value), undefined, value);
  }
});

function board(name: string, applyHosts: string[] = []): JobBoardView {
  return { provider: "ashby", sourceKey: name, company: name.toUpperCase(), pageUrl: `https://jobs.ashbyhq.com/${name}`, open: 12, applyHosts };
}
function sources(answers: Record<string, JobBoardView>) {
  return useJobSources({ jobSearch: {
    state: async () => ({ companies: [{ id: "ashby/acme", company: "ACME", pageUrl: "https://jobs.ashbyhq.com/acme" }] }),
    board: async (address: string) => answers[address] ?? Promise.reject(new Error("认不出这个招聘页用的系统")),
  } } as unknown as DesktopApi);
}

test("a task needs only the address of a careers page, typed or taken from the followed companies", async () => {
  const state = sources({ "https://jobs.ashbyhq.com/acme": board("acme"), "careers.beta.test": board("beta") });
  await state.load();
  assert.equal(state.offered.value.length, 1);
  await state.add("https://jobs.ashbyhq.com/acme");
  assert.equal(state.offered.value.length, 0, "a company that was picked is not offered again");
  state.address.value = " careers.beta.test ";
  // Pressing "next" with an address still in the field takes it along.
  assert.deepEqual((await state.settle())?.map(({ company }) => company), ["ACME", "BETA"]);
  assert.equal(state.address.value, "");
  await state.add("careers.beta.test");
  assert.equal(state.companies.value.length, 2, "the same company counts once");
});

test("an address that cannot be read keeps the dialog open and says why", async () => {
  const state = sources({});
  assert.equal(await state.settle(), undefined);
  assert.equal(state.error.value, "请先加一家公司的招聘页");
  state.address.value = "https://example.test/careers";
  assert.equal(await state.settle(), undefined);
  assert.match(state.error.value!, /认不出/u);
  assert.equal(state.address.value, "https://example.test/careers", "what was typed stays");
});
