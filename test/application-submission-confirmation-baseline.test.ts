import assert from "node:assert/strict";
import test from "node:test";

import {
  createSubmissionFixture,
  PREPARE_INPUT,
} from "./support/application-submission-fixture.js";

test("a text condition already shown before the click records a pending receipt", async () => {
  const value = await createSubmissionFixture({
    page: {
      url: "https://jobs.example/apply",
      text: "Acme Backend Engineer\nSubmit Application\nPlease complete required fields",
    },
  });
  const intent = await value.submissions.prepare(PREPARE_INPUT);
  await value.submissions.confirm(intent.id);
  const receipt = await value.submissions.submit({
    intentId: intent.id, confirmationKind: "text", confirmationValue: "Application",
  });
  assert.equal(value.submitCalls.length, 1);
  assert.equal(receipt.status, "pending");
  assert.equal(receipt.applicationId, null);
  assert.equal(value.applications.length, 0);
  const [precheck] = value.waitRequests;
  assert.deepEqual(
    { kind: precheck?.kind, value: precheck?.value },
    { kind: "text", value: "Application" },
  );
});

test("a url condition matching the form URL itself records a pending receipt", async () => {
  const value = await createSubmissionFixture({
    page: { url: "https://jobs.example/apply?step=review", text: "Review" },
  });
  const intent = await value.submissions.prepare({
    ...PREPARE_INPUT, targetUrl: "https://jobs.example/apply?step=review",
  });
  await value.submissions.confirm(intent.id);
  const receipt = await value.submissions.submit({
    intentId: intent.id, confirmationKind: "url", confirmationValue: "jobs.example/apply",
  });
  assert.equal(value.submitCalls.length, 1);
  assert.equal(receipt.status, "pending");
  assert.equal(value.applications.length, 0);
});

test("a condition that only appears after the click confirms the receipt", async () => {
  const value = await createSubmissionFixture({
    page: {
      url: "https://jobs.example/apply", text: "Submit Application",
      afterClick: { url: "https://jobs.example/apply/thanks", text: "Thank you, we received it" },
    },
  });
  const intent = await value.submissions.prepare(PREPARE_INPUT);
  await value.submissions.confirm(intent.id);
  const receipt = await value.submissions.submit({
    intentId: intent.id, confirmationKind: "url", confirmationValue: "/apply/thanks",
  });
  assert.equal(value.submitCalls.length, 1);
  assert.equal(receipt.status, "confirmed");
  assert.equal(receipt.applicationId, "application-1");
});
