import assert from "node:assert/strict";
import test from "node:test";

import { createSubmissionReceiptConfirmationDraft } from "../src/agent-task/submission-approval.js";
import { createApplicationSubmissionTools } from "../src/tools/application-submission-tools.js";
import { createSubmissionFixture, PREPARE_INPUT } from "./support/application-submission-fixture.js";

test("the uncertain-submission card names the job it asks the user to vouch for", async () => {
  const value = await createSubmissionFixture({ waitFails: true });
  const intent = await value.submissions.prepare(PREPARE_INPUT);
  await value.submissions.confirm(intent.id);
  const receipt = await value.submissions.submit({
    intentId: intent.id, confirmationKind: "text", confirmationValue: "received",
  });
  assert.equal(receipt.status, "pending");

  const authority = await value.submissions.assertReceiptAuthority(receipt.id);
  assert.equal(authority.taskId, intent.taskId);
  const draft = createSubmissionReceiptConfirmationDraft(receipt.id, authority.submission);
  assert.deepEqual(draft.preview.summary, [
    { label: "公司", value: intent.company },
    { label: "岗位", value: intent.role },
    { label: "简历", value: intent.resumeTitle },
    { label: "目标页面", value: "https://jobs.example" },
  ]);
  assert.equal(JSON.stringify(draft.preview).includes(receipt.id), false);
  assert.equal(draft.scopeKey, `submission-receipt:${receipt.id}`);
});

test("the tool puts the job on the card the user sees", async () => {
  const value = await createSubmissionFixture({ waitFails: true });
  const intent = await value.submissions.prepare(PREPARE_INPUT);
  await value.submissions.confirm(intent.id);
  const receipt = await value.submissions.submit({
    intentId: intent.id, confirmationKind: "text", confirmationValue: "received",
  });
  const requested: Array<{ preview: { summary?: Array<{ label: string; value: string }> } }> = [];
  const approvals = {
    request: async (draft: (typeof requested)[number]) => {
      requested.push(draft);
      return { id: "approval-1" };
    },
  };
  const tool = createApplicationSubmissionTools(value.submissions, approvals as never)
    .find((candidate) => candidate.name === "confirm_submission_receipt");
  assert.ok(tool);
  await tool.execute("call-1", { receiptId: receipt.id });
  assert.deepEqual(
    requested[0]?.preview.summary?.slice(0, 2),
    [{ label: "公司", value: intent.company }, { label: "岗位", value: intent.role }],
  );
});
