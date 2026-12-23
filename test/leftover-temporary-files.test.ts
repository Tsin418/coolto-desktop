import assert from "node:assert/strict";
import { mkdir, mkdtemp, readdir, rm, symlink, utimes, writeFile } from "node:fs/promises";
import { randomBytes, randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";

import { removeLeftoverTemporaryFiles } from "../src/desktop/main/leftover-temporary-files.js";

const START = Date.parse("2026-12-23T08:00:00.000Z");

async function profile(t: test.TestContext): Promise<{ root: string; put(path: string, writtenAt?: number): Promise<string> }> {
  const root = await mkdtemp(join(tmpdir(), "coolto-leftover-"));
  t.after(() => rm(root, { recursive: true, force: true, maxRetries: 5 }));
  return {
    root,
    async put(path, writtenAt = START - 60_000) {
      const full = join(root, path);
      await mkdir(dirname(full), { recursive: true });
      await writeFile(full, "encrypted text");
      await utimes(full, new Date(writtenAt), new Date(writtenAt));
      return path;
    },
  };
}

async function left(root: string): Promise<string[]> {
  const entries = await readdir(root, { recursive: true, withFileTypes: true });
  return entries.filter((entry) => !entry.isDirectory())
    .map((entry) => join(entry.parentPath, entry.name).slice(root.length + 1).replaceAll("\\", "/")).sort();
}

// A save writes "<file>.<uuid>.tmp" and renames it. A kill between the two left that file in the
// profile for good, with the whole (encrypted) chat, draft or mail connection in it.
test("what an interrupted save left behind is gone after the next start, in every store", async (t) => {
  const { root, put } = await profile(t);
  const kept = await Promise.all([
    "conversations/scope/a.coolto", "resume-drafts/scope/b.coolto", "agent-harness/scope/state.coolto",
    "agent-evidence/scope/c.coolto", "calendar-links/scope/links.coolto", "mail-connections/scope/connections.coolto",
    "mail-connections/scope/clients.coolto", "onboarding/scope.coolto", "sync/scope/payload-key.coolto",
    "delivery-resume-files/scope/manifest.coolto", "local-desktop/identity.json", "ai-provider/config.coolto",
    "materials/scope/commit.enc",
  ].map((path) => put(path)));
  await Promise.all(kept.map((path) =>
    put(path.startsWith("materials/") ? `${path}.${randomBytes(8).toString("hex")}.tmp` : `${path}.${randomUUID()}.tmp`)));

  await removeLeftoverTemporaryFiles(root, START);

  assert.deepEqual(await left(root), [...kept].sort());
});

test("a file written since the app started, a foreign name and other folders are left alone", async (t) => {
  const { root, put } = await profile(t);
  const kept = await Promise.all([
    put(`conversations/scope/a.coolto.${randomUUID()}.tmp`, START + 1),
    put("conversations/scope/notes.tmp"),
    put("conversations/scope/a.coolto.tmp"),
    put(`conversations/scope/${randomUUID()}.tmp.coolto`),
    put(`conversations/scope/holiday.docx.${randomUUID()}.tmp`),
    put(`Network/Cookies.coolto.${randomUUID()}.tmp`),
    put(`downloads/offer.coolto.${randomUUID()}.tmp`),
    put(`x.coolto.${randomUUID()}.tmp`),
  ]);
  await mkdir(join(root, "conversations", "scope", `folder.coolto.${randomUUID()}.tmp`));

  await removeLeftoverTemporaryFiles(root, START);

  assert.deepEqual(await left(root), [...kept].sort());
  assert.equal((await readdir(join(root, "conversations", "scope"))).filter((name) => name.startsWith("folder.")).length, 1);
});

test("a folder that is a link to somewhere else is not entered", async (t) => {
  const { root, put } = await profile(t);
  const elsewhere = await profile(t);
  const foreign = await elsewhere.put(`a.coolto.${randomUUID()}.tmp`);
  await put("conversations/scope/a.coolto");
  await symlink(elsewhere.root, join(root, "conversations", "linked"), "junction");
  await removeLeftoverTemporaryFiles(root, START);
  assert.deepEqual(await left(elsewhere.root), [foreign]);
});

test("a new profile without any folder starts normally", async (t) => {
  const { root } = await profile(t);
  await removeLeftoverTemporaryFiles(root, START);
  await removeLeftoverTemporaryFiles(join(root, "missing"), START);
  assert.deepEqual(await left(root), []);
});
