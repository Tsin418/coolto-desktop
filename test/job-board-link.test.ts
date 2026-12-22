import assert from "node:assert/strict";
import test from "node:test";

const base = "../src/desktop/renderer/src/agent-tasks/";
const { jobBoardSource } = await import(`${base}job-board-link.js`) as {
  jobBoardSource(value: string, provider: "greenhouse" | "lever"): { provider: string; sourceKey: string } | undefined;
};

test("a company's job page is accepted as the source, whichever type was selected", () => {
  for (const [value, provider, key] of [
    ["https://boards.greenhouse.io/acme", "greenhouse", "acme"],
    ["job-boards.greenhouse.io/Acme/jobs/4012345?gh_src=x", "greenhouse", "acme"],
    ["https://boards.greenhouse.io/embed/job_board?for=acme", "greenhouse", "acme"],
    ["https://boards-api.greenhouse.io/v1/boards/acme/jobs", "greenhouse", "acme"],
    ["https://jobs.lever.co/acme-labs/0f1c", "lever", "acme-labs"],
  ] as const) {
    for (const selected of ["greenhouse", "lever"] as const) {
      assert.deepEqual(jobBoardSource(value, selected), { provider, sourceKey: key }, value);
    }
  }
});

test("a plain key keeps the selected type; other sites are refused, not guessed", () => {
  assert.deepEqual(jobBoardSource(" Acme ", "lever"), { provider: "lever", sourceKey: "acme" });
  for (const value of ["", "https://www.linkedin.com/company/acme", "https://boards.greenhouse.io/",
    "https://boards.greenhouse.io.evil.test/acme", "两个 词"]) {
    assert.equal(jobBoardSource(value, "greenhouse"), undefined, value);
  }
});
