import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

import { createToolRegistry, type ToolRegistryDependencies } from "../src/tools/registry.js";

/** Stands for any service: a tool is only built here, never run. */
const service: unknown = new Proxy(function anything() { /* never called for its result */ }, {
  get: (_target, key) => key === "then" || typeof key === "symbol" ? undefined : service,
  apply: () => service,
});
const everything = new Proxy({}, {
  get: (_target, key) => key === "conversationId" ? "chat" : key === "agentOrchestrated" ? undefined : service,
  has: () => true,
}) as ToolRegistryDependencies;

test("with every service there, the model still gets no tool that submits, and none of the retired ones", () => {
  const names = createToolRegistry(everything).map(({ name }) => name);
  assert.ok(names.length > 60, `only ${names.length} tools: ${names.join(", ")}`);
  assert.equal(new Set(names).size, names.length);
  assert.ok(names.includes("prepare_application_submission"), "the application is prepared and handed to the user");
  const gone = names.filter((name) => name === "browser_submit" || name.startsWith("browser_recruiting_form") ||
    /^(?:get_runtime_info|get_current_user|get_preferences|resolve_preferences)$/u.test(name) ||
    /material/u.test(name) && !/experience/u.test(name) ||
    /^(?:prepare|record)_(?:follow_up|interview_brief|strategy|risk)/u.test(name));
  assert.deepEqual(gone, []);
});

test("nothing in the app submits a form of a web page by itself", () => {
  const files = (directory: string): string[] => readdirSync(directory).flatMap((name) => {
    const path = join(directory, name);
    return statSync(path).isDirectory() ? files(path) : path.endsWith(".ts") ? [path] : [];
  });
  const hits = ["src/browser", "src/desktop/main", "src/tools", "src/agent-task"].flatMap(files)
    .filter((path) => /submitElement|requestSubmit\(|\bform\.submit\(/u.test(readFileSync(path, "utf8")));
  assert.deepEqual(hits, []);
});
