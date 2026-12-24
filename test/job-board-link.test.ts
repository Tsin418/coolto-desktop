import assert from "node:assert/strict";
import test from "node:test";

const base = "../src/desktop/renderer/src/agent-tasks/";
const { jobBoardSource } = await import(`${base}job-board-link.js`) as {
  jobBoardSource(value: string): { provider: string; sourceKey: string } | undefined;
};

test("the address of a company's job page says which service it is", () => {
  for (const [value, provider, key] of [
    ["https://boards.greenhouse.io/acme", "greenhouse", "acme"],
    ["job-boards.greenhouse.io/Acme/jobs/4012345?gh_src=x", "greenhouse", "acme"],
    ["https://boards.greenhouse.io/embed/job_board?for=acme", "greenhouse", "acme"],
    ["https://boards-api.greenhouse.io/v1/boards/acme/jobs", "greenhouse", "acme"],
    ["https://jobs.lever.co/acme-labs/0f1c", "lever", "acme-labs"],
  ] as const) {
    assert.deepEqual(jobBoardSource(value), { provider, sourceKey: key }, value);
  }
});

test("a bare name could be either service, and other sites are not supported: refused, not guessed", () => {
  for (const value of ["", " Acme ", "https://www.linkedin.com/company/acme", "https://boards.greenhouse.io/",
    "https://boards.greenhouse.io.evil.test/acme", "两个 词"]) {
    assert.equal(jobBoardSource(value), undefined, value);
  }
});
