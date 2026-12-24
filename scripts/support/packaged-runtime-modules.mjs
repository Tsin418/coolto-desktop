/**
 * electron-builder.yml leaves out of the package what the app never loads from node_modules. This
 * says what it does load, following the sources like the build does, and fails when a package is
 * missing any of it, a dependency of it, or a licence text.
 */
import { spawnSync } from "node:child_process";
import { existsSync, realpathSync } from "node:fs";
import { mkdir, mkdtemp, open, rm, writeFile } from "node:fs/promises";
import { createRequire, isBuiltin } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve, sep } from "node:path";

import { extractFile, getRawHeader } from "@electron/asar";
import { build } from "esbuild";
import ts from "typescript";

import { closure, filesBelow, missingLicences, packageFolder, readJson } from "./packaged-dependencies.mjs";

export const ROOT = resolve(import.meta.dirname, "..", "..");
/** Bundled into the main process, as in electron.vite.config.ts. */
const INLINED = ["@earendil-works/pi-ai", "@earendil-works/pi-agent-core"];
/** tesseract.js picks one of these by what the processor and the language data need. */
const CORES = ["", "-simd", "-relaxedsimd"].flatMap((kind) => [`tesseract-core${kind}`, `tesseract-core${kind}-lstm`]);
/** Loaded by another package, from a name the sources never spell out. */
const INDIRECT = [
  "pdfjs-dist/legacy/build/pdf.worker.mjs",
  "tesseract.js/src/worker-script/index.js",
  ...CORES.map((name) => `tesseract.js-core/${name}`),
];
/** Read as files, by package. */
const DATA = {
  "pdfjs-dist": ["cmaps", "standard_fonts", "wasm", "iccs"],
  "tesseract.js-core": CORES.map((name) => `${name}.wasm`),
};

/** Package names the bundled main process and the OCR process require while they run. */
export async function runtimeModules(root = ROOT) {
  const manifest = await readJson(join(root, "package.json"));
  const external = ["electron", ...Object.keys(manifest.dependencies).filter((name) => !INLINED.includes(name))];
  const known = new Set([...external, ...INLINED, ...Object.keys(manifest.devDependencies)]);
  const found = new Set();
  for (const [entry, options] of [
    ["src/desktop/main/index.ts", { external }],
    ["src/desktop/main/material/material-ocr-worker-entry.ts", { packages: "external" }],
  ]) {
    const result = await build({
      absWorkingDir: root, entryPoints: [entry], bundle: true, write: false, platform: "node",
      format: "cjs", target: "node22", logLevel: "silent", define: { "import.meta.url": "__filename" }, ...options,
    });
    collect(result.outputFiles[0].text, known, found);
  }
  found.delete("electron");
  return [...found].sort();
}

function collect(code, known, found) {
  const visit = (node) => {
    if (ts.isCallExpression(node) && node.arguments[0] && ts.isStringLiteralLike(node.arguments[0])) {
      const specifier = node.arguments[0].text;
      const callee = node.expression.getText();
      const loads = node.expression.kind === ts.SyntaxKind.ImportKeyword ||
        /(?:^|\.)(?:__require|require\d*|nodeRequire\d*(?:\.resolve)?|require\.resolve|load|resolvePackage)$/u.test(callee);
      if (/^(?:@[\w.-]+\/)?[\w][\w.-]*(?:\/[\w./-]+)?$/u.test(specifier) && !isBuiltin(specifier) &&
        (known.has(packageName(specifier)) || (loads && /require|import/iu.test(callee)))) found.add(specifier);
    }
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile("bundle.js", code, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS));
}

const packageName = (specifier) => specifier.split("/").slice(0, specifier.startsWith("@") ? 2 : 1).join("/");
const runtimeSpecifiers = (modules) => [...modules, ...INDIRECT];
const runtimeNames = (modules) => [...new Set(runtimeSpecifiers(modules).map(packageName))];

/** What `tree`, an unpacked app.asar, lacks of what the installation in `root` says it needs. */
export async function missingFromTree(tree, { root = ROOT, modules, canvas }) {
  const inApp = await closure(tree, runtimeNames(modules), canvas);
  const missing = [...inApp.missing];
  // The package folder alone is not enough, and the file cannot be tried out for another processor.
  const native = canvas && `@napi-rs/canvas-${canvas}/skia.${canvas}.node`;
  if (native && !existsSync(join(tree, "node_modules", native))) missing.push(native);
  const from = createRequire(join(tree, "out", "main", "index.cjs"));
  for (const specifier of runtimeSpecifiers(modules)) {
    try {
      if (!from.resolve(specifier).startsWith(tree)) missing.push(`${specifier} is only found outside the app`);
    } catch {
      missing.push(specifier);
    }
  }
  for (const [name, paths] of Object.entries(DATA)) {
    const installed = packageFolder(name, root, root);
    // Not installed at all is reported by the closure.
    if (!installed) continue;
    for (const path of paths) {
      for (const file of await filesBelow(join(installed, path))) {
        const inPackage = `${name}/${relative(installed, file).split(sep).join("/")}`;
        if (!existsSync(join(tree, "node_modules", inPackage))) missing.push(inPackage);
      }
    }
  }
  missing.push(...await missingLicences(tree, root, canvas));
  return [...new Set(missing)];
}

/**
 * Which files of the archive the checks look at. Writing out all of them takes minutes on Windows,
 * where every new file is scanned.
 */
async function wanted(modules, canvas) {
  const { packages } = await closure(ROOT, runtimeNames(modules), canvas);
  const names = new Set([...packages.values()].map(({ name }) => name));
  const owner = /^(?:.*\/)?node_modules\/((?:@[^/]+\/)?[^/]+)\//u;
  return (path) => path.startsWith("out/main/") || path.startsWith("node_modules/") &&
    (names.has(owner.exec(path)?.[1]) || /\/(?:package\.json|(?:licen[cs]e|notice|copying)[^/]*)$/iu.test(path));
}

/** Writes the files `keep` picks from the archive to `tree`, the unpacked native ones included. */
async function extract(archive, tree, keep) {
  const files = [];
  const visit = (node, path) => {
    if (node.files) for (const [name, child] of Object.entries(node.files)) visit(child, path ? `${path}/${name}` : name);
    else if (node.link === undefined && keep(path)) files.push(path);
  };
  visit(getRawHeader(archive).header, "");
  for (const path of files) {
    await mkdir(dirname(join(tree, path)), { recursive: true });
    await writeFile(join(tree, path), extractFile(archive, join(...path.split("/"))));
  }
}

/** "x64" or "arm64", from the header of the app's executable. */
async function architecture(executable) {
  const file = await open(executable);
  try {
    const read = async (length, position) => (await file.read(Buffer.alloc(length), 0, length, position)).buffer;
    const header = await read(64, 0);
    const code = header.toString("latin1", 0, 2) === "MZ"
      ? (await read(2, header.readUInt32LE(60) + 4)).readUInt16LE(0)
      : header.readUInt32LE(4);
    const arch = { 0x8664: "x64", 0xaa64: "arm64", 0x01000007: "x64", 0x0100000c: "arm64" }[code];
    if (!arch) throw new Error(`Unknown processor type ${code} of ${executable}`);
    return arch;
  } finally {
    await file.close();
  }
}

/** Fails when the packaged app lacks a module; `resources` is its folder with app.asar. */
export async function checkRuntimeModules({ executable, resources }) {
  const platform = /\.exe$/iu.test(executable) ? "win32" : "darwin";
  const arch = await architecture(executable);
  const canvas = `${platform}-${arch}${platform === "win32" ? "-msvc" : ""}`;
  const modules = await runtimeModules();
  // Node resolves to real paths, and the temporary folder of macOS is behind a link.
  const tree = realpathSync(await mkdtemp(join(tmpdir(), "coolto-asar-")));
  try {
    await extract(join(resources, "app.asar"), tree, await wanted(modules, canvas));
    const missing = await missingFromTree(tree, { modules, canvas });
    if (missing.length) throw new Error(`The package lacks what the app loads:\n${missing.join("\n")}`);
    // Loading them finds what they require without declaring it. Native code of a foreign processor
    // cannot load here, and the entry of the OCR thread only runs inside a thread.
    if (platform === process.platform && arch === process.arch) {
      load(tree, runtimeSpecifiers(modules).filter((name) => name !== "tesseract.js/src/worker-script/node/index.js"));
    }
    return `${modules.length} runtime modules and every licence text are in the package`;
  } finally {
    await rm(tree, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}

/** Requires each module from inside the unpacked app, in a process of its own. */
export function load(tree, specifiers) {
  const script = `const from = require("node:module").createRequire(${JSON.stringify(join(tree, "out", "main", "index.cjs"))});
for (const name of ${JSON.stringify(specifiers)}) {
  try { from(name); } catch (error) { console.error(name + ": " + error.message); process.exitCode = 1; }
}
process.exit();`;
  const env = { ...process.env };
  delete env.NODE_PATH;
  delete env.NODE_OPTIONS;
  const result = spawnSync(process.execPath, ["-e", script], { cwd: tree, env, encoding: "utf8", timeout: 120_000 });
  if (result.status !== 0) throw new Error(`Modules of the package do not load:\n${result.stderr || result.error?.message}`);
}
