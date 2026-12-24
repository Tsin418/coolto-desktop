// node scripts/scale/seed.mjs <folder>  -> builds the seeding script and runs it in Electron on that profile.
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";

const repo = resolve(import.meta.dirname, "..", "..");
const folder = process.argv[2];
if (!folder) throw new Error("usage: node scripts/scale/seed.mjs <profile folder>");
const require = createRequire(join(repo, "package.json"));
const out = join(repo, "out/scale/seed.cjs");
await require("esbuild").build({
  entryPoints: [join(repo, "scripts/scale/seed-scale-data.ts")], outfile: out, bundle: true,
  platform: "node", format: "cjs", target: "node22", logLevel: "warning",
  external: ["electron", "pdfjs-dist", "mammoth", "tesseract.js", "@napi-rs/canvas"],
  define: { "import.meta.url": "__filename" },
});
const run = spawnSync(require("electron"), [out, `--user-data-dir=${resolve(folder)}`], { stdio: "inherit", cwd: repo });
process.exit(run.status ?? 1);
