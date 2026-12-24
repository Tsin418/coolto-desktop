import { access, readFile, stat } from "node:fs/promises";
import { createRequire } from "node:module";
import { basename, join, resolve } from "node:path";

import { extractFile, listPackage } from "@electron/asar";
import { FuseV1Options, getCurrentFuseWire } from "@electron/fuses";
import { checkRuntimeModules } from "./support/packaged-runtime-modules.mjs";
import { verifyNativeCalendarRuntime } from "./verify-native-calendar-runtime.mjs";

const appPath = resolve(process.argv[2] ?? "");
if (!process.argv[2]) throw new Error("Usage: verify-release-hardening <app-path>");

const isMac = appPath.endsWith(".app");
const resources = isMac
  ? join(appPath, "Contents", "Resources")
  : join(appPath, "resources");
const executable = isMac
  ? join(appPath, "Contents", "MacOS", basename(appPath, ".app"))
  : join(appPath, "Coolto.exe");
const asarPath = join(resources, "app.asar");
const nativePath = join(resources, "native", "coolto-core.node");

await Promise.all([access(executable), access(asarPath), access(nativePath)]);
const files = await listPackage(asarPath);
const normalized = files.map((file) =>
  file.replaceAll("\\", "/").replace(/^\/+/, ""),
);
requireFile(normalized, "out/main/index.cjs");
requireFile(normalized, "out/main/index.bin");
requireFile(normalized, "out/main/material-ocr-worker.cjs");
// The OCR utility process needs its own entry file. It holds no Agent code; the protected
// markers are searched in the whole archive below, so this file is covered as well.
const allowedMainFiles = new Set([
  "out/main/index.cjs",
  "out/main/index.bin",
  "out/main/material-ocr-worker.cjs",
]);
const unexpectedMainFiles = normalized.filter(
  (file) => file.startsWith("out/main/") && !allowedMainFiles.has(file),
);
if (unexpectedMainFiles.length) {
  throw new Error(
    `Release contains unprotected main-process files:\n${unexpectedMainFiles.join("\n")}`,
  );
}

const forbidden = normalized.filter(
  (file) =>
    !file.startsWith("node_modules/") &&
    (/(^|\/)\.(env|git)(\.|\/|$)/u.test(file) ||
      /\.(cjsc|map|ts|tsx|vue)$/u.test(file) ||
      file.endsWith("/bytecode-loader.cjs") ||
      /(^|\/)(test|tests|local-docs|scripts)(\/|$)/u.test(file)),
);
if (forbidden.length) {
  throw new Error(`Release contains forbidden files:\n${forbidden.join("\n")}`);
}

// Missing modules or licence texts, after electron-builder.yml left files out.
const modules = await checkRuntimeModules({ executable, resources });

const entry = extractFile(asarPath, archivePath("index.cjs"));
const payload = extractFile(asarPath, archivePath("index.bin"));
assertEncryptedPayload(payload);
assertNoProtectedMarkers(await readFile(asarPath));
const ocrWorker = extractFile(asarPath, archivePath("material-ocr-worker.cjs"));
if (ocrWorker.byteLength > 65_536) {
  throw new Error("The OCR worker entry is unexpectedly large: main-process code may be bundled into it");
}
if (entry.byteLength > 4096) throw new Error("Protected main loader is unexpectedly large");
if (payload.byteLength < 100_000) throw new Error("Protected main payload is unexpectedly small");
const nativeSize = (await stat(nativePath)).size;
if (nativeSize < 10_000) throw new Error("Native protection module is unexpectedly small");
const require = createRequire(import.meta.url);
const nativeBinding = require(nativePath);
if (
  typeof nativeBinding.runProtectedMain !== "function" ||
  "decryptProtectedMain" in nativeBinding
) {
  throw new Error("Native protection module exposes an unsafe release interface");
}
const calendarRuntime = isMac
  ? verifyNativeCalendarRuntime(nativePath)
  : { skipped: "not macOS" };

const fuses = await getCurrentFuseWire(executable);
const enabled = 49;
const disabled = 48;
const expected = new Map([
  [FuseV1Options.RunAsNode, disabled],
  [FuseV1Options.EnableCookieEncryption, enabled],
  [FuseV1Options.EnableNodeOptionsEnvironmentVariable, disabled],
  [FuseV1Options.EnableNodeCliInspectArguments, disabled],
  [FuseV1Options.EnableEmbeddedAsarIntegrityValidation, enabled],
  [FuseV1Options.OnlyLoadAppFromAsar, enabled],
  [FuseV1Options.LoadBrowserProcessSpecificV8Snapshot, disabled],
  [FuseV1Options.GrantFileProtocolExtraPrivileges, enabled],
]);
for (const [fuse, state] of expected) {
  if (fuses[fuse] !== state) {
    throw new Error(`Unexpected fuse state for ${FuseV1Options[fuse]}`);
  }
}

const sourceMaps = await findFiles(appPath, ".map");
if (sourceMaps.length) {
  throw new Error(`Release contains source maps:\n${sourceMaps.join("\n")}`);
}
process.stdout.write(
  `${JSON.stringify({ appPath, asarFiles: files.length, entryBytes: entry.byteLength,
    payloadBytes: payload.byteLength, nativeBytes: nativeSize,
    calendarRuntime, modules, fuses: "verified" }, null, 2)}\n`,
);

function requireFile(files, expectedPath) {
  if (!files.includes(expectedPath)) throw new Error(`Missing ${expectedPath}`);
}

function archivePath(fileName) {
  return join("out", "main", fileName);
}

function assertEncryptedPayload(payload) {
  if (payload.subarray(0, 8).toString("ascii") !== "CLTOENC1") {
    throw new Error("Protected main payload header is invalid");
  }
  assertNoProtectedMarkers(payload);
}

function assertNoProtectedMarkers(bytes) {
  const markers = [
    "你是 Coolto 桌面端的本地求职 Agent",
    "生成简历采用 Agent 全编排流程",
  ];
  for (const marker of markers) {
    if (bytes.includes(Buffer.from(marker, "utf8"))) {
      throw new Error("Protected Agent prompt remains readable in release archive");
    }
  }
}

async function findFiles(root, suffix) {
  const { readdir } = await import("node:fs/promises");
  const found = [];
  for (const entry of await readdir(root, { withFileTypes: true })) {
    const path = join(root, entry.name);
    if (entry.isDirectory()) found.push(...(await findFiles(path, suffix)));
    else if (entry.name.endsWith(suffix)) found.push(path);
  }
  return found;
}
