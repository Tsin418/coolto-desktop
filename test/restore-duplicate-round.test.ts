import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import {
  closeWorkspaces, exportWorkspace, fillWorkspace, openWorkspace, restoreFrom,
} from "./support/data-restore-workspace.js";

const folder = await mkdtemp(join(tmpdir(), "coolto-restore-round-"));
test.after(async () => {
  await rm(folder, { recursive: true, force: true, maxRetries: 5 });
  await closeWorkspaces();
});

test("two rounds with one number, as a restore can leave them, can both still be changed", async () => {
  const space = await openWorkspace();
  const { applied, interview } = await fillWorkspace(space);
  const file = join(folder, "backup.json");
  await exportWorkspace(space, file);
  await space.interviews.delete(interview.id);
  const value = {
    roundNumber: 1, interviewType: "hr" as const, scheduledAt: "2027-02-01T02:00:00.000Z",
    timezone: "Asia/Shanghai", status: "scheduled" as const,
  };
  const again = await space.interviews.create(applied.id, value);
  await restoreFrom(space, file);
  assert.equal((await space.interviews.list(applied.id)).length, 2);

  for (const id of [again.id, interview.id]) {
    assert.equal((await space.interviews.update(id, { ...value, status: "completed" })).status, "completed");
  }
  // Moving one onto a number that is taken is still refused.
  const next = await space.interviews.create(applied.id, { ...value, roundNumber: 2 });
  await assert.rejects(() => space.interviews.update(next.id, value), /第 1 轮面试已存在/u);
});
