#!/usr/bin/env node

import { lstat, open, readFile, stat, unlink } from "node:fs/promises";
import { stderr, stdin, stdout } from "node:process";
import { createInterface } from "node:readline";
import { Writable } from "node:stream";

import { buildExportAad } from "../privacy/export-canonical.js";
import { decryptExportPayload, EXPORT_MAX_BYTES, ExportDecryptError } from "../privacy/export-crypto.js";
import type { ExportEnvelopeV1 } from "../privacy/export-types.js";

const USAGE = [
  "用法：npm run export:decrypt -- <导出文件> <输出文件>",
  "导出密码会在运行后询问，也可以从标准输入传入；不要写在命令里。",
].join("\n");
const DAMAGED = "导出文件已损坏或不完整，没有写入任何文件。";
const NOT_AN_EXPORT = "这不是 Coolto 的数据导出文件，没有写入任何文件。";

async function main(): Promise<void> {
  const [input, output, ...rest] = process.argv.slice(2);
  // An unexpected argument may be a passphrase, so it is never repeated here.
  if (!input || !output || rest.length > 0 || input.startsWith("-") || output.startsWith("-")) {
    throw new Error(`参数不正确。\n${USAGE}`);
  }
  if (await lstat(output).then(() => true, () => false)) throw alreadyExists(output);
  const envelope = await readEnvelope(input);
  const content = await decrypt(envelope, await readPassphrase());
  await writeNewFile(output, content);
  stdout.write(`已解密到 ${output}\n这个文件没有加密，请妥善保管，用完后删除。\n`);
}

async function readEnvelope(path: string): Promise<ExportEnvelopeV1> {
  let text: string;
  try {
    if ((await stat(path)).size > EXPORT_MAX_BYTES) throw new Error(NOT_AN_EXPORT);
    text = await readFile(path, "utf8");
  } catch (error: unknown) {
    if (errorCode(error) === "ENOENT") throw new Error(`找不到导出文件：${path}`);
    if (errorCode(error)) throw new Error(`无法读取导出文件（${errorCode(error)}）：${path}`);
    throw error;
  }
  let value: Partial<ExportEnvelopeV1> | null;
  try {
    value = JSON.parse(text) as Partial<ExportEnvelopeV1> | null;
  } catch {
    throw new Error(text.includes('"coolto-data-export"') ? DAMAGED : NOT_AN_EXPORT);
  }
  if (value?.format !== "coolto-data-export") throw new Error(NOT_AN_EXPORT);
  if (value.schemaVersion !== 1) throw new Error("本工具不支持这个导出文件的版本，请更新 Coolto 源码后再试。");
  const { encryption, manifest, payload } = value;
  const encoded = [payload, encryption?.salt, encryption?.nonce, encryption?.tag];
  if (!manifest || encoded.some((item) => typeof item !== "string")) throw new Error(DAMAGED);
  return value as ExportEnvelopeV1;
}

async function decrypt(envelope: ExportEnvelopeV1, passphrase: string): Promise<Buffer> {
  const { format, exportId, scope, snapshot, manifest, encryption, payload } = envelope;
  const aad = buildExportAad(format, exportId, scope, snapshot, manifest.body, manifest.rootSha256);
  try {
    return await decryptExportPayload({ ...encryption, payload }, passphrase, aad);
  } catch (error: unknown) {
    if (!(error instanceof ExportDecryptError)) throw error;
    throw new Error(error.reason === "damaged"
      ? DAMAGED
      : "导出密码不对，没有写入任何文件。如果确定密码正确，说明导出文件已损坏。");
  }
}

async function readPassphrase(): Promise<string> {
  if (stdin.isTTY) return askPassphrase();
  stderr.write("正在从标准输入读取导出密码…\n");
  const chunks: Buffer[] = [];
  for await (const chunk of stdin) chunks.push(Buffer.from(chunk as Uint8Array));
  // Piping adds a line ending, and Windows PowerShell may add a byte order mark.
  return Buffer.concat(chunks).toString("utf8").replace(/^\uFEFF/u, "").replace(/\r?\n$/u, "");
}

/** Readline edits the line; its echo goes to a stream that drops everything. */
async function askPassphrase(): Promise<string> {
  const silent = new Writable({ write: (_chunk, _encoding, done) => done() });
  const terminal = createInterface({ input: stdin, output: silent, terminal: true, historySize: 0 });
  const { promise, resolve, reject } = Promise.withResolvers<string>();
  const cancel = (): void => reject(new Error("已取消，没有写入任何文件。"));
  terminal.once("line", resolve).once("SIGINT", cancel).once("close", cancel);
  stderr.write("导出密码（输入时不显示）：");
  try {
    return await promise;
  } finally {
    terminal.close();
    stderr.write("\n");
  }
}

async function writeNewFile(path: string, content: Buffer): Promise<void> {
  const handle = await open(path, "wx", 0o600).catch((error: unknown) => {
    if (errorCode(error) === "EEXIST") throw alreadyExists(path);
    if (errorCode(error) === "ENOENT") throw new Error(`输出文件夹不存在：${path}`);
    throw new Error(`无法创建输出文件（${errorCode(error)}）：${path}`);
  });
  try {
    await handle.writeFile(content);
    await handle.sync();
    await handle.close();
  } catch (error: unknown) {
    await handle.close().catch(() => undefined);
    await unlink(path).catch(() => undefined);
    throw new Error(`写入输出文件失败（${errorCode(error)}），已删除未写完的文件：${path}`);
  }
}

function alreadyExists(path: string): Error {
  return new Error(`输出文件已存在，不会覆盖：${path}`);
}

function errorCode(error: unknown): string | undefined {
  return (error as NodeJS.ErrnoException | null)?.code;
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  stderr.write(`解密失败：${message}\n`);
  process.exitCode = 1;
});
