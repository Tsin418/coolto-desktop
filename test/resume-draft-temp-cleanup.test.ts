import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { ResumeDraftFileRepository } from "../src/desktop/main/resume-drafts/draft-file-repository.js";
import { createLocalResumeDraft } from "../src/resume/draft/projection.js";
import type { ResumeDraftCodec } from "../src/resume/draft/types.js";
import { createReadySaveFixture } from "./support/resume-save-fixture.js";

// The temporary copy written before the atomic rename holds the whole (encrypted) draft.
// When the rename finally fails it must be removed, not left next to the drafts.
test("a failed final rename removes the temporary draft copy", async () => {
  const directory = await mkdtemp(join(tmpdir(), "coolto-draft-temp-"));
  try {
    const { ready } = await createReadySaveFixture();
    const draft = createLocalResumeDraft({ ownerId: "user-1", conversationId: "c1", workspace: ready });
    const destination = join(directory, `${draft.artifactId}.coolto-resume`);
    let blockRename = true;
    const codec: ResumeDraftCodec = {
      encode: (value) => {
        // Runs after the current file was read and before the temporary file is written:
        // a directory at the destination makes the rename fail on every platform.
        if (blockRename) mkdirSync(destination);
        blockRename = false;
        return new TextEncoder().encode(value);
      },
      decode: (value) => new TextDecoder().decode(value),
    };
    const repository = new ResumeDraftFileRepository("user-1", directory, codec);

    await assert.rejects(repository.save(draft));
    const leftovers = (await readdir(directory)).filter((name) => name.endsWith(".tmp"));
    assert.deepEqual(leftovers, []);
  } finally {
    await rm(directory, { recursive: true, force: true, maxRetries: 5 });
  }
});
