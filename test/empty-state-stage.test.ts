import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { createUuidV7 } from "../src/sync/uuid-v7.js";

import { isAvailableGeneralResume, isAvailableResume, newestJob, resolveEmptyStateStage, tabToPickAJob } from
  "../src/desktop/renderer/src/app/empty-state-stage.js";

test("first-use guidance builds a general resume before asking for a JD", () => {
  assert.equal(resolveEmptyStateStage({
    experienceCount: 0,
    generalResumeCount: 0,
    deliveryResumeFileCount: 0,
    jdCount: 0,
    applicationCount: 0,
  }), "experience_intake");
  assert.equal(resolveEmptyStateStage({
    experienceCount: 3,
    generalResumeCount: 0,
    deliveryResumeFileCount: 0,
    jdCount: 0,
    applicationCount: 0,
  }), "general_resume");
  assert.equal(resolveEmptyStateStage({
    experienceCount: 3,
    generalResumeCount: 1,
    deliveryResumeFileCount: 0,
    jdCount: 0,
    applicationCount: 0,
  }), "job_target");
});

test("without a model service the chat first says how to set one up", () => {
  const facts = {
    experienceCount: 3, generalResumeCount: 1, deliveryResumeFileCount: 0, jdCount: 2, applicationCount: 1,
  };
  assert.equal(resolveEmptyStateStage({ ...facts, aiReady: false }), "ai_setup");
  assert.equal(resolveEmptyStateStage({ ...facts, aiReady: true }), "active_search");
  assert.equal(resolveEmptyStateStage(facts), "active_search");
});

test("existing application journeys are not reset by the new onboarding step", () => {
  assert.equal(resolveEmptyStateStage({
    experienceCount: 3,
    generalResumeCount: 0,
    deliveryResumeFileCount: 0,
    jdCount: 2,
    applicationCount: 1,
  }), "active_search");
});

// Someone with a finished resume was asked for their experience again and again, and never got to a job.
test("an original resume is enough to go on to jobs and applications", () => {
  assert.equal(resolveEmptyStateStage({
    experienceCount: 0,
    generalResumeCount: 0,
    deliveryResumeFileCount: 1,
    jdCount: 0,
    applicationCount: 0,
  }), "job_target");
  assert.equal(resolveEmptyStateStage({
    experienceCount: 0,
    generalResumeCount: 0,
    deliveryResumeFileCount: 1,
    jdCount: 1,
    applicationCount: 0,
  }), "application");
  assert.equal(resolveEmptyStateStage({
    experienceCount: 0,
    generalResumeCount: 0,
    deliveryResumeFileCount: 0,
    jdCount: 1,
    applicationCount: 2,
  }), "active_search", "applications recorded by hand count as well");
});

// "可以投递了" stood above a job although there was no resume of any kind.
test("a job without any resume asks for a resume before applying", () => {
  const facts = { experienceCount: 3, generalResumeCount: 0, deliveryResumeFileCount: 0, resumeCount: 0, jdCount: 1, applicationCount: 0 };
  assert.equal(resolveEmptyStateStage(facts), "job_resume");
  assert.equal(resolveEmptyStateStage({ ...facts, resumeCount: 1 }), "application", "one written for the job is enough");
  assert.equal(resolveEmptyStateStage({ ...facts, deliveryResumeFileCount: 1 }), "application");
  assert.equal(resolveEmptyStateStage({ ...facts, applicationCount: 1 }), "active_search");
  assert.equal(isAvailableResume({ cloud: null, local: { generationReady: false } } as never), false, "a draft that never got finished");
  assert.equal(isAvailableResume({ cloud: null, local: { generationReady: true } } as never), true);
  assert.equal(isAvailableResume({ cloud: { status: "archived" }, local: null } as never), false);
});

// The list of jobs is sorted by title, so the card named whichever job came first in the alphabet.
test("the job to apply to is the one saved last", () => {
  const older = { id: createUuidV7(Date.now() - 60_000), title: "A 前端" };
  const newer = { id: createUuidV7(), title: "Z 后端" };
  const foreign = { id: "ffffffff-ffff-4fff-8fff-ffffffffffff", title: "B" };
  assert.equal(newestJob([older, foreign, newer]), newer);
  assert.equal(newestJob([foreign]), foreign);
  assert.equal(newestJob([]), undefined);
});

test("a ready local general draft completes onboarding before cloud save", () => {
  assert.equal(isAvailableGeneralResume({
    entryId: "local:general",
    displayTitle: "通用简历",
    cloud: null,
    local: {
      artifactId: "general",
      title: "通用简历",
      jdId: null,
      jdTitle: null,
      targetRole: null,
      updatedAt: "2026-08-29T00:00:00.000Z",
      checkpointCount: 1,
      hasPendingChange: false,
      generationStrategy: "general",
      generationReady: true,
    },
    syncStatus: "local_only",
    availableOperations: ["open"],
  }), true);
});

test("an empty tracker says what it is for and how to start", async () => {
  const { knownTexts } = await import("../src/desktop/renderer/src/i18n/locale.js");
  const stage = readFileSync("src/desktop/renderer/src/components/ApplicationTrackerStage.vue", "utf8");
  const hint = /FIRST_APPLICATION_HINT = "([^"]+)"/u.exec(stage)?.[1] ?? "";
  assert.match(hint, /“记录投递”/u, "names the button that starts it");
  assert.match(knownTexts()[hint] ?? "", new RegExp(knownTexts()["记录投递"]!, "u"));
  assert.match(stage, /!hasApplications \? FIRST_APPLICATION_HINT/u);
});

test("keeping the original goes to the search while no job is saved", () => {
  assert.equal(tabToPickAJob([]), "search");
  assert.equal(tabToPickAJob([{ archived: true }]), "search");
  assert.equal(tabToPickAJob([{ archived: true }, { archived: false }]), "mine");
});
