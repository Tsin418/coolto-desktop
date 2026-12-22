import assert from "node:assert/strict";
import test from "node:test";

import { statusHistoryConsistent } from "../src/tracker/status-history.js";
import type { ApplicationRecord, ApplicationTransitionInput } from "../src/tracker/types.js";
import { noop, openStore, putAsset, ready } from "./support/tracker-real-store.js";

const { ApplicationSyncStore } = await import(
  "../src/desktop/main/application-library/application-sync-store.js"
);
const { ApplicationProposalService } = await import(
  "../src/desktop/main/application-library/application-proposal-service.js"
);
const { parseApplicationTransition } = await import(
  "../src/desktop/main/application-library/application-ipc-validation.js"
);
const { StatusEventReader } = await import("../src/desktop/main/tracker/status-event-reader.js");

async function setup() {
  const store = await openStore();
  putAsset(store, "job_description", "jd-1", { title: "Backend" });
  putAsset(store, "resume", "res-1", { title: "Resume", contentHash: "a".repeat(64) });
  const applications = new ApplicationSyncStore(store, noop, ready);
  const proposals = new ApplicationProposalService(store, applications);
  const events = new StatusEventReader(store, ready);
  const { id } = await proposals.execute((await proposals.prepareCreate({
    jdId: "jd-1", resumeId: "res-1", companyName: "Acme", roleName: "Backend", deliveryMethod: "manual",
  })).id);
  const move = async (transition: ApplicationTransitionInput) => {
    const input = parseApplicationTransition({ applicationId: id, transition });
    const proposal = await proposals.prepareTransition(input.applicationId, input.transition);
    return await proposals.execute(proposal.id) as ApplicationRecord;
  };
  return { id, events, proposals, move };
}

// A rejection set by mistake could only be undone by deleting the application.
test("a final status set by mistake can be corrected and the history keeps both", async () => {
  const { id, events, move } = await setup();
  await move({ toStatus: "rejected", reason: "Position closed" });
  await assert.rejects(move({ toStatus: "screening" }), /非法投递状态迁移/u);

  const corrected = await move({ toStatus: "screening", correction: true, reason: "Wrong company" });
  assert.equal(corrected.status, "screening");
  assert.equal(corrected.rejectionReason, null, "the reason belonged to the rejection that never was");

  const history = await events.list(id);
  assert.deepEqual(history.map((event) => [event.fromStatus, event.toStatus, event.reason, event.correction === true]), [
    ["applied", "rejected", "Position closed", false],
    ["rejected", "screening", "Wrong company", true],
  ]);
  assert.equal(statusHistoryConsistent({ ...corrected, syncStatus: "clean" }, history), true);
  assert.equal((await move({ toStatus: "interviewing" })).status, "interviewing", "the flow goes on");
});

test("a correction may go back a step or between final statuses, but not to the same status", async () => {
  const { move } = await setup();
  await move({ toStatus: "screening" });
  assert.equal((await move({ toStatus: "applied", correction: true })).status, "applied");
  assert.equal((await move({ toStatus: "offer", correction: true })).status, "offer");
  assert.equal((await move({ toStatus: "no_response", correction: true })).status, "no_response");
  await assert.rejects(move({ toStatus: "no_response", correction: true }), /非法投递状态迁移/u);
  const rejected = await move({ toStatus: "rejected", correction: true, reason: "They wrote back" });
  assert.equal(rejected.rejectionReason, "They wrote back");
});

test("a correction is reviewed like every other status change: a stale one is refused", async () => {
  const { id, proposals, move } = await setup();
  await move({ toStatus: "rejected" });
  const stale = await proposals.prepareTransition(id, { toStatus: "applied", correction: true });
  await move({ toStatus: "offer", correction: true });
  await assert.rejects(proposals.execute(stale.id), /投递记录已变化/u);
});
