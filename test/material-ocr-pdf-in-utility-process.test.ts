import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import test from "node:test";

/**
 * Scans are recognized in an Electron utility process. pdf.js decides once, while it loads,
 * whether it runs in Node, so a child process that looks like that one is the smallest check.
 */
test("a scanned PDF is drawn in the Electron utility process, not only in plain Node", () => {
  const directory = mkdtempSync(join(tmpdir(), "coolto-ocr-utility-"));
  const script = join(directory, "utility.mts");
  const url = (path: string) => JSON.stringify(pathToFileURL(join(process.cwd(), path)).href);
  writeFileSync(script, `
    import { createRequire } from "node:module";
    Object.defineProperty(process, "versions", { value: { ...process.versions, electron: "43.0.0" }, configurable: true });
    Object.defineProperty(process, "type", { value: "utility", configurable: true });
    const { scannedPdfPages } = await import(${url("src/desktop/main/material/material-ocr-pdf-pages.ts")});
    const pdf = "%PDF-1.4\\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\\n"
      + "3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 100 100]>>endobj\\ntrailer<</Root 1 0 R>>\\n%%EOF";
    const pages = [];
    for await (const page of scannedPdfPages(new Uint8Array(Buffer.from(pdf, "latin1")), createRequire(${url("package.json")}))) pages.push(page);
    console.log("pages=" + pages.length + " type=" + process.type);
  `);
  try {
    const run = spawnSync(process.execPath, ["--import", "tsx", script], { cwd: process.cwd(), encoding: "utf8", timeout: 60_000 });
    assert.match(run.stdout, /pages=1 type=utility/u, run.stderr);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
