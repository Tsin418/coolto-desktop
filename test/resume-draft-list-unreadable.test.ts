import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { recentLocalDiagnostics } from "../src/diagnostics/local-event-log.js";
import { ResumeDraftFileRepository } from "../src/desktop/main/resume-drafts/draft-file-repository.js";
import { ResumeDraftService } from "../src/desktop/main/resume-drafts/resume-draft-service.js";
import type { ResumeDraftCodec } from "../src/resume/draft/types.js";
import { createReadySaveFixture } from "./support/resume-save-fixture.js";

// A zero-length file left by a power cut, or ciphertext the OS key store can no longer
// decrypt, must not hide every other draft: the library page, new generations (which list
// drafts to find their own) and save-to-library (which links through the list) all need it.
const PREFIX = "ENC:";
const codec: ResumeDraftCodec = {
  encode: (value) => new TextEncoder().encode(`${PREFIX}${value}`),
  decode: (value) => {
    const text = new TextDecoder().decode(value);
    if (!text.startsWith(PREFIX)) throw new Error("Error while decrypting the ciphertext");
    return text.slice(PREFIX.length);
  },
};

async function withDirectory(run: (directory: string) => Promise<void>): Promise<void> {
  const directory = await mkdtemp(join(tmpdir(), "coolto-draft-unreadable-"));
  try {
    await run(directory);
  } finally {
    await rm(directory, { recursive: true, force: true, maxRetries: 5 });
  }
}

test("unreadable draft files are skipped, kept on disk and reported once", async () => {
  await withDirectory(async (directory) => {
    const drafts = new ResumeDraftService(
      "user-1", new ResumeDraftFileRepository("user-1", directory, codec),
    );
    const { ready } = await createReadySaveFixture();
    const created = await drafts.syncWorkspace({ conversationId: "c1", workspace: ready });
    const damaged = [
      ["zero-length", new Uint8Array()],
      ["undecryptable", new TextEncoder().encode("not ciphertext")],
      ["truncated", new TextEncoder().encode(`${PREFIX}{"schemaVersion":`)],
    ] as const;
    for (const [, bytes] of damaged) {
      await writeFile(join(directory, `${randomUUID()}.coolto-resume`), bytes);
    }
    const before = recentLocalDiagnostics(200).length;

    const listed = await drafts.list();
    assert.deepEqual(listed.map((draft) => draft.artifactId), [created.draft.artifactId]);
    assert.equal((await readdir(directory)).length, 1 + damaged.length, "damaged files stay on disk");
    const reported = recentLocalDiagnostics(200).slice(before);
    assert.equal(reported.length, damaged.length);
    assert.ok(reported.every((event) =>
      event.action === "app_start" && event.phase === "failure" &&
      event.detail?.stage === "resume_draft_unreadable"));
    assert.ok(reported.every((event) => !JSON.stringify(event).includes(directory)));

    await drafts.list();
    assert.equal(recentLocalDiagnostics(200).length, before + damaged.length, "reported once");

    // A new generation (no artifactId yet) lists drafts to find its own: it must still save.
    const next = await drafts.syncWorkspace({
      conversationId: "c2",
      workspace: { ...ready, candidateId: "candidate-after-damage" },
    });
    assert.equal(next.created, true);
  });
});

test("an unavailable key store still fails the whole list instead of hiding drafts", async () => {
  await withDirectory(async (directory) => {
    const drafts = new ResumeDraftService(
      "user-1", new ResumeDraftFileRepository("user-1", directory, codec),
    );
    const { ready } = await createReadySaveFixture();
    await drafts.syncWorkspace({ conversationId: "c1", workspace: ready });
    const locked: ResumeDraftCodec = {
      encode: () => { throw new Error("系统安全存储不可用，拒绝明文保存本地简历"); },
      decode: () => { throw new Error("系统安全存储不可用，拒绝明文保存本地简历"); },
    };
    await assert.rejects(
      new ResumeDraftFileRepository("user-1", directory, locked).list(),
      /系统安全存储不可用/u,
    );
  });
});
