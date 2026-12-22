import assert from "node:assert/strict";
import test from "node:test";

import { resumeRequestIntent } from "../src/jd/resume-request-intent.js";

test("a request in English is understood like one in Chinese", () => {
  for (const text of [
    "Create a tailored resume for the job “Engineer”.",
    "Here is a job description, please write my resume for it",
    "Save this job and then make a CV",
    "Don't write a cover letter, just create the resume.",
  ]) assert.equal(resumeRequestIntent(text), "requested", text);
  for (const text of [
    "Only save this job for now", "Please don't create a resume yet", "Save the JD without making a resume",
  ]) assert.equal(resumeRequestIntent(text), "declined", text);
  assert.equal(resumeRequestIntent("What do you think of my resume?"), undefined);
  assert.equal(resumeRequestIntent("根据这个岗位生成简历"), "requested");
});
