import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import ts from "typescript";

import { jobFetcher, setJobNetwork } from "../src/desktop/main/job-search/job-boards.js";

const SRC = join(import.meta.dirname, "..", "src");

/** `import("x")` that runs and is not bundled in: no type, and no file of this repository. */
function lateImports(path: string): string[] {
  const text = readFileSync(path, "utf8");
  if (!/\bimport\s*\(/u.test(text)) return [];
  const found: string[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword &&
      !/^["']\.{1,2}\//u.test(node.arguments[0]?.getText() ?? "")) found.push(node.getText());
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true));
  return found;
}

test("nothing of the main process is imported while it runs", () => {
  // The released app runs its main bundle as a script, where every `import("...")` fails: the job
  // search worked in development and could reach no site in the installed app.
  const found = readdirSync(SRC, { recursive: true, encoding: "utf8" })
    .map((path) => path.replaceAll("\\", "/"))
    .filter((path) => /\.ts$/u.test(path) && !path.startsWith("desktop/renderer/"))
    .flatMap((path) => lateImports(join(SRC, path)).map((call) => `${path} ${call}`));
  assert.deepEqual(found, []);
});

test("the job search uses the network the app hands over at its start", async () => {
  const asked: string[] = [];
  setJobNetwork(async (url) => {
    asked.push(url);
    return new Response("{\"ok\":true}", { headers: { "content-type": "application/json" } });
  });
  assert.deepEqual(await jobFetcher.reader(["jobs.example.com"]).json("https://jobs.example.com/list"), { ok: true });
  assert.deepEqual(asked, ["https://jobs.example.com/list"]);
  const start = readFileSync(join(SRC, "desktop/main/index.ts"), "utf8");
  assert.match(start, /setJobNetwork\(\(url, init\) => net\.fetch\(url, init\)\);\s+registerDesktopIpc\(/u);
});
