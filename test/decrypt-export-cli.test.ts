import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";

import type { PrivacyApi } from "../src/api/privacy-api.js";
import { DataExportService } from "../src/desktop/main/privacy/data-export-service.js";
import { buildLocalBusinessSnapshot } from "../src/desktop/main/privacy/local-business-export-snapshot.js";
import type { LocalEntity } from "../src/desktop/main/sync/local-sync-types.js";
import { canonicalExportJson, offlineScopeDigest } from "../src/privacy/export-canonical.js";
import type { ExportEnvelopeV1 } from "../src/privacy/export-types.js";

const CLI = fileURLToPath(new URL("../src/cli/decrypt-export.ts", import.meta.url));
const REPO = fileURLToPath(new URL("..", import.meta.url));
const PASSPHRASE = " 导出密码 with spaces é ";
const API = "local://desktop";
const OWNER = "owner-decrypt-cli";
const CONVERSATIONS = [{ id: "chat-1", messages: [{ role: "user", content: "你好 👋\n第二行" }] }];
const EXPERIENCE = {
  entityType: "experience", entityId: "exp-1", entityVersion: 1, localVersion: 1, syncStatus: "clean",
  operation: "upsert", changedAt: "2026-12-22T09:00:00.000Z", payload: { id: "exp-1", title: "实习" },
} as LocalEntity;

let root: string;
let exported: string;
let envelope: ExportEnvelopeV1;

// The file under test is the one the app itself writes from 「导出本机数据」.
before(async () => {
  root = await mkdtemp(join(tmpdir(), "coolto-decrypt-cli-"));
  exported = join(root, "my data.coolto-export.json");
  const scopeDigest = offlineScopeDigest(API, OWNER);
  const service = new DataExportService(
    {} as PrivacyApi,
    { read: async () => ({ payload: { conversations: CONVERSATIONS }, hasPending: false }) },
    { choosePath: async () => exported },
    () => ({ ownerId: OWNER, apiBaseUrl: API, scopeDigest }),
    {
      read: async () => buildLocalBusinessSnapshot({
        source: { listEntities: (type) => type === "experience" ? [EXPERIENCE] : [] },
        accountScopeDigest: scopeDigest,
      }),
    },
  );
  await service.export({
    includeCloudAssets: false, includeConversations: true, includeDrafts: false, includeTasks: false, includeFiles: false,
    passphrase: PASSPHRASE,
  });
  envelope = JSON.parse(await readFile(exported, "utf8")) as ExportEnvelopeV1;
});
after(() => rm(root, { recursive: true, force: true }));

interface Run { code: number | null; output: string }

/** Runs the tool with `input` on stdin; `terminal` makes that stdin look like a console. */
async function run(args: string[], input: string, terminal = false): Promise<Run> {
  const consoleStdin = `process.stdin.isTTY = true;
    process.stdin.setRawMode = (on) => { process.stderr.write(on ? "[raw on]" : "[raw off]"); return process.stdin; };`;
  const child = spawn(process.execPath, [
    "--import", "tsx",
    ...(terminal ? ["--import", `data:text/javascript,${encodeURIComponent(consoleStdin)}`] : []),
    CLI, ...args,
  ], { cwd: REPO, timeout: 30_000, windowsHide: true });
  let output = "";
  child.stdout.setEncoding("utf8").on("data", (chunk: string) => { output += chunk; });
  child.stderr.setEncoding("utf8").on("data", (chunk: string) => { output += chunk; });
  // A run that refuses its arguments may exit before it reads anything.
  child.stdin.on("error", () => undefined);
  child.stdin.end(input);
  const { promise, resolve, reject } = Promise.withResolvers<number | null>();
  child.once("error", reject);
  child.once("close", resolve);
  const code = await promise;
  assert.ok(!output.includes(PASSPHRASE.trim()), `the passphrase was printed: ${output}`);
  return { code, output };
}

async function freshOutput(name: string): Promise<{ folder: string; output: string }> {
  const folder = await mkdtemp(join(root, `${name}-`));
  return { folder, output: join(folder, "plain.json") };
}

async function assertRefused(args: { file: string; input: string; message: RegExp; terminal?: boolean }): Promise<void> {
  const { folder, output } = await freshOutput("refused");
  const result = await run([args.file, output], args.input, args.terminal);
  assert.equal(result.code, 1, result.output);
  assert.match(result.output, args.message);
  assert.doesNotMatch(result.output, /\n\s+at |Unsupported state/u);
  assert.deepEqual(await readdir(folder), []);
}

async function damagedCopy(name: string, content: string | ExportEnvelopeV1): Promise<string> {
  const file = join(root, name);
  await writeFile(file, typeof content === "string" ? content : canonicalExportJson(content));
  return file;
}

test("a piped passphrase opens the export exactly as it was written", async () => {
  for (const ending of ["", "\n", "\r\n"]) {
    const { output } = await freshOutput("piped");
    const result = await run([exported, output], `${PASSPHRASE}${ending}`);
    assert.equal(result.code, 0, result.output);
    const text = await readFile(output, "utf8");
    const content = JSON.parse(text) as { cloud: { entries: Array<{ value: unknown }> }; local: unknown };
    assert.equal(text, canonicalExportJson(content));
    assert.deepEqual(content.cloud.entries.map((entry) => entry.value), [EXPERIENCE.payload]);
    assert.deepEqual(content.local, { conversations: CONVERSATIONS });
  }
});

test("Windows PowerShell's byte order mark before a piped passphrase is ignored", async () => {
  const { output } = await freshOutput("bom");
  const result = await run([exported, output], `\uFEFF${PASSPHRASE}\r\n`);
  assert.equal(result.code, 0, result.output);
});

test("typing the passphrase on a terminal shows a prompt but not the passphrase", async () => {
  const { output } = await freshOutput("typed");
  const result = await run([exported, output], `${PASSPHRASE}x\u007f\r`, true);
  assert.equal(result.code, 0, result.output);
  assert.match(result.output, /\[raw on\].*导出密码.*\[raw off\]/su);
  assert.doesNotMatch(result.output, /with|spaces/u);
  assert.match(await readFile(output, "utf8"), /实习/u);
});

test("Ctrl+C at the prompt cancels and writes nothing", async () => {
  await assertRefused({ file: exported, input: "half typed\u0003", message: /已取消.*没有写入/su, terminal: true });
});

test("a wrong passphrase is named as such and writes nothing", async () => {
  await assertRefused({ file: exported, input: "not the passphrase\n", message: /导出密码不对.*没有写入/su });
  await assertRefused({ file: exported, input: "short\n", message: /导出密码长度必须为 8–512 个字符/u });
});

test("a damaged export is named as such even with the right passphrase", async () => {
  const text = canonicalExportJson(envelope);
  const flipped = Buffer.from(envelope.payload, "base64");
  flipped[flipped.length - 1]! ^= 1;
  const files = await Promise.all([
    damagedCopy("cut.json", text.slice(0, -40)),
    damagedCopy("flipped.json", { ...envelope, payload: flipped.toString("base64") }),
    damagedCopy("short-payload.json", { ...envelope, payload: envelope.payload.slice(0, -8) }),
    damagedCopy("header.json", { ...envelope, exportId: "another-export" }),
    damagedCopy("salt.json", { ...envelope, encryption: { ...envelope.encryption, salt: "AAAA" } }),
    damagedCopy("no-manifest.json", { ...envelope, manifest: undefined } as unknown as ExportEnvelopeV1),
  ]);
  for (const file of files) {
    await assertRefused({ file, input: `${PASSPHRASE}\n`, message: /已损坏.*没有写入/su });
  }
});

test("a file that is not an export, or is missing, is refused before asking", async () => {
  const other = await damagedCopy("other.json", "{\"hello\":1}");
  await assertRefused({ file: other, input: "", message: /不是 Coolto 的数据导出文件/u });
  await assertRefused({ file: join(root, "missing.json"), input: "", message: /找不到导出文件/u });
  const newer = await damagedCopy("newer.json", { ...envelope, schemaVersion: 2 } as unknown as ExportEnvelopeV1);
  await assertRefused({ file: newer, input: "", message: /版本/u });
});

test("an existing file is never overwritten, not even the export itself", async () => {
  const { output } = await freshOutput("existing");
  await writeFile(output, "keep me");
  const result = await run([exported, output], `${PASSPHRASE}\n`);
  assert.equal(result.code, 1);
  assert.match(result.output, /已存在/u);
  assert.equal(await readFile(output, "utf8"), "keep me");
  assert.equal((await run([exported, exported], `${PASSPHRASE}\n`)).code, 1);
  assert.equal(await readFile(exported, "utf8"), canonicalExportJson(envelope));
});

test("a missing output folder is explained", async () => {
  const result = await run([exported, join(root, "nowhere", "plain.json")], `${PASSPHRASE}\n`);
  assert.equal(result.code, 1);
  assert.match(result.output, /输出文件夹不存在/u);
});

test("a passphrase on the command line is refused without repeating it", async () => {
  const { folder, output } = await freshOutput("argument");
  for (const extra of [[PASSPHRASE], [`--passphrase=${PASSPHRASE}`]]) {
    const result = await run([exported, output, ...extra], "");
    assert.equal(result.code, 1);
    assert.match(result.output, /用法/u);
  }
  assert.deepEqual(await readdir(folder), []);
});
