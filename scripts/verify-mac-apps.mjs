import { spawnSync } from "node:child_process";
import { join } from "node:path";

// Checks both packaged macOS apps: the right processor, a native module for both, an intact signature.
// Usage: node scripts/verify-mac-apps.mjs dist-electron
const root = process.argv[2] ?? "dist-electron";
const problems = [];
for (const [folder, architecture] of [["mac", "x86_64"], ["mac-arm64", "arm64"]]) {
  const app = join(root, folder, "Coolto.app");
  expect(`${folder}: the app runs on ${architecture} only`,
    architectures(join(app, "Contents", "MacOS", "Coolto")), [architecture]);
  expect(`${folder}: the native module runs on both`,
    architectures(join(app, "Contents", "Resources", "native", "coolto-core.node")), ["arm64", "x86_64"]);
  const signature = run("codesign", ["--verify", "--deep", "--strict", "--verbose=2", app]);
  expect(`${folder}: the signature is intact`, signature.status === 0 ? "intact" : signature.text, "intact");
}
if (problems.length > 0) {
  console.error(`\n${problems.length} problem(s):\n${problems.join("\n")}`);
  process.exitCode = 1;
}

function architectures(file) {
  const result = run("lipo", ["-archs", file]);
  // lipo ends the list with a space.
  return result.status === 0 ? result.text.split(/\s+/u).sort() : result.text;
}

function run(command, args) {
  const result = spawnSync(command, args, { encoding: "utf8" });
  return {
    status: result.error ? 1 : result.status,
    text: (result.error?.message ?? `${result.stdout}${result.stderr}`).trim(),
  };
}

function expect(name, actual, expected) {
  const passed = JSON.stringify(actual) === JSON.stringify(expected);
  console.log(`${passed ? "ok  " : "FAIL"} ${name}`);
  if (!passed) problems.push(`${name}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}
