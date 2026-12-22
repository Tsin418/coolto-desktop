import { createRequire } from "node:module";
import { mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { build } from "esbuild";

// Image OCR runs in a utility process, which needs its own entry file beside the main bundle.
// It is the only other file a hardened release allows there (verify-release-hardening.mjs).
const output = resolve(process.argv[2] ?? "out/main/material-ocr-worker.cjs");
await mkdir(dirname(output), { recursive: true });
await build({
  entryPoints: [resolve("src/desktop/main/material/material-ocr-worker-entry.ts")],
  outfile: output,
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node22",
  minify: false,
  packages: "external",
  external: ["electron"],
  // CommonJS has no import.meta; esbuild would leave createRequire(undefined) behind, which
  // throws while the worker loads and takes all OCR with it.
  banner: { js: 'const __workerFileUrl = require("node:url").pathToFileURL(__filename).href;' },
  define: { "import.meta.url": "__workerFileUrl" },
});
// Without a parent process the entry does nothing, so loading it here only proves that it loads.
createRequire(import.meta.url)(output);
