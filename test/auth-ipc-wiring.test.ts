import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("Windows release smoke rejects blank renderers and unhandled rejections", async () => {
  const source = await readFile(new URL(
    "../scripts/verify-windows-installer.mjs", import.meta.url,
  ), "utf8");
  assert.match(source, /target\.url\?\.startsWith\("file:"\)/u);
  assert.match(source, /UnhandledPromiseRejection/u);
  assert.match(source, /fatalStderr/u);
  const unpacked = await readFile(new URL(
    "../scripts/verify-windows-unpacked.mjs", import.meta.url,
  ), "utf8");
  assert.match(unpacked, /target\.url\?\.startsWith\("file:"\)/u);
  assert.match(unpacked, /fatalStderr/u);
});
