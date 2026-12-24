import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import {
  closeWorkspaces, exportWorkspace, fillWorkspace, openWorkspace, restoreFrom,
} from "./support/data-restore-workspace.js";

const { createPreferences } = await import("../src/desktop/main/" + "preference/create-preferences.js");
const { ProfileProposalService } = await import("../src/desktop/main/" + "profile/profile-proposal-service.js");

const folder = await mkdtemp(join(tmpdir(), "coolto-settings-"));
test.after(async () => {
  await rm(folder, { recursive: true, force: true, maxRetries: 5 });
  await closeWorkspaces();
});

const old = await openWorkspace();
const saved = await fillWorkspace(old);
const settings = {
  lastQuery: { keyword: "产品经理", city: "杭州", kind: "social" },
  companyFilter: { keyword: "产品", city: "上海" }, watch: false, dismissed: ["tencent/1", "tencent/2"],
};
await old.followedCompanies.addSettings(settings);
old.syncStore.muteInterview(saved.interview.id, true);
const file = join(folder, "backup.coolto-export.json");
await exportWorkspace(old, file);

const count = (added: number, existing = 0) => ({ added, existing, invalid: 0, noRoom: 0 });

test("jobs put away, the search words, the check's switch and a silenced interview come back", async () => {
  const fresh = await openWorkspace();
  const counts = await restoreFrom(fresh, file);
  assert.deepEqual([counts.job_search, counts.reminder_off], [count(1), count(1)]);
  assert.deepEqual(await fresh.followedCompanies.settings(), settings);
  assert.deepEqual(fresh.syncStore.mutedInterviews(), [saved.interview.id]);
  const again = await restoreFrom(fresh, file);
  assert.deepEqual([again.job_search, again.reminder_off], [count(0, 1), count(0, 1)]);
});

test("what is chosen on this computer stays, and a switch of an interview that is here is not touched", async () => {
  const other = await openWorkspace();
  await restoreFrom(other, file);
  other.syncStore.muteInterview(saved.interview.id, false);
  await other.followedCompanies.addSettings({ lastQuery: null, companyFilter: { keyword: "", city: "" }, watch: true, dismissed: ["x/3"] });
  const counts = await restoreFrom(other, file);
  assert.deepEqual(counts.reminder_off, count(0, 1));
  assert.deepEqual(other.syncStore.mutedInterviews(), []);

  const chosen = await openWorkspace();
  const mine = { lastQuery: { keyword: "数据", city: "", kind: "social" }, companyFilter: { keyword: "", city: "北京" }, watch: true, dismissed: ["x/3"] };
  await chosen.followedCompanies.addSettings(mine);
  await restoreFrom(chosen, file);
  assert.deepEqual(await chosen.followedCompanies.settings(),
    { ...mine, watch: false, dismissed: ["tencent/1", "tencent/2", "x/3"] });
});

// The services are built again when the pages load after a restore, not only at the next start.
test("a preference from a backup is part of the profile as soon as the services are built again", async () => {
  const fresh = await openWorkspace();
  await restoreFrom(fresh, file);
  const profileProposals = new ProfileProposalService(fresh.profiles);
  await createPreferences({
    ownerId: fresh.ownerId, syncStore: fresh.syncStore, changed: () => undefined, profiles: fresh.profiles, profileProposals,
  });
  assert.equal((await fresh.profiles.getUserProfile()).resumeStyle, "direct");
  assert.deepEqual(await fresh.preferences.listStored(), []);
});

test("the switches of an offer's and a task's deadline come back too, and ones of deleted records do not", async () => {
  const source = await openWorkspace();
  const kept = await fillWorkspace(source);
  const offer = `offer:${kept.interview.applicationId}`;
  source.syncStore.muteInterview(offer, true);
  source.syncStore.muteInterview("due:no-such-reminder", true);
  const backup = join(folder, "deadlines.coolto-export.json");
  await exportWorkspace(source, backup);

  const fresh = await openWorkspace();
  assert.deepEqual((await restoreFrom(fresh, backup)).reminder_off, count(1));
  assert.deepEqual(fresh.syncStore.mutedInterviews(), [offer]);
});
