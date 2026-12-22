import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import test from "node:test";

const script = fileURLToPath(new URL("../scripts/run-and-explain.mjs", import.meta.url));

function run(code: string, actions: string) {
  return spawnSync(process.execPath, [script, "node", "-e", `"${code}"`], {
    encoding: "utf8", env: { ...process.env, GITHUB_ACTIONS: actions },
  });
}

test("a failing command keeps its exit code and explains itself on GitHub", () => {
  const failed = run("console.log('first 100%');console.error('broken here');process.exit(3)", "true");
  assert.equal(failed.status, 3);
  assert.match(failed.stdout, /^::error title=[^:]*::.*100%25/mu);
  assert.match(failed.stdout, /^::error .*broken here/mu);
});

test("a passing command, or one outside GitHub, adds nothing", () => {
  const passed = run("console.log('fine')", "true");
  assert.equal(passed.status, 0);
  assert.equal(passed.stdout.trim(), "fine");
  const local = run("process.exit(2)", "");
  assert.equal(local.status, 2);
  assert.doesNotMatch(local.stdout, /::error/u);
});

test("the failed tests are quoted rather than the end of the log", async () => {
  const { annotations, failureText } = await import(new URL("../scripts/run-and-explain.mjs", import.meta.url).href) as {
    failureText(output: string): string;
    annotations(title: string, text: string): string[];
  };
  const text = failureText("ok 1\n\u001B[31m✖ failing tests:\u001B[39m\r\n\r\n✖ keeps the file\n  expected 1\n");
  assert.equal(text, "failing tests:\n\n✖ keeps the file\n  expected 1");
  assert.equal(annotations("t", "x".repeat(100_000)).length, 8);
  assert.deepEqual(annotations("t", "a\nb"), ["::error title=t (1)::a%0Ab"]);
});
