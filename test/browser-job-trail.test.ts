import assert from "node:assert/strict";
import test from "node:test";

import type { JdRecord } from "../src/api/types.js";
import { jobOfTrail } from "../src/desktop/main/browser/browser-job-trail.js";

const job = (id: string, sourceUrl: string | null) => ({ id, title: `Job ${id}`, company: "Acme", sourceUrl }) as JdRecord;
const found = (trail: string[], ...sources: string[]) => jobOfTrail(trail, sources.map((source, index) => job("abc"[index]!, source)))?.id;

test("the saved job of a form is the one the user came from", () => {
  const a = "https://boards.example/acme/jobs/4012345"; const b = "https://boards.example/acme/jobs/4099999";
  assert.equal(found([`${b}/apply`], a, b), "b");
  assert.equal(found(["https://careers.example/apply?gh_jid=4012345"], a, b), "a");
  assert.equal(found(["https://boards.example/embed/job_app?for=acme&token=4012345"], a, b), "a");
  assert.equal(found(["https://hr.example/form", a], a, b), "a");
  assert.equal(found(["https://hr.example/form", "https://boards.example/acme"], a, b), undefined);
  assert.equal(jobOfTrail(["https://hr.example/form"], [job("c", null)]), undefined);
  assert.equal(jobOfTrail(["not an address", a], [job("x", "also none"), job("a", a)])?.id, "a");
});

test("steps between the job and its form do not hide it", () => {
  const linkedin = "https://www.linkedin.com/jobs/view/3912345678/";
  assert.equal(found(["https://acme.wd5.myworkdayjobs.com/en-US/careers/job/Berlin/Engineer_R1234567/apply",
    "https://acme.wd5.myworkdayjobs.com/en-US/careers/job/Berlin/Engineer_R1234567", `${linkedin}?trk=x&eBP=y`], linkedin), "a", "the site of the employer");
  const own = "https://hr.example/jobs/7654321";
  assert.equal(found(["https://hr.example/application/88888888/step-2", "https://hr.example/login?next=apply", own], own), "a");
  assert.equal(found(["https://hr.example/careers/senior-engineer/apply", "https://hr.example/careers/senior-engineer"], "https://hr.example/careers/senior-engineer"), "a");
});

test("a saved job the user has left for another one is not taken for it", () => {
  const a = "https://x.example/jobs/7654321";
  assert.equal(found(["https://x.example/jobs/9999999/apply", "https://x.example/jobs/9999999", a], a), undefined);
  assert.equal(found(["https://hr.example/form", "https://x.example/jobs", a], a), undefined, "through the list");
  assert.equal(found(["https://hr.example/form", "https://www.bing.com/search?q=acme", a], a), undefined, "through a search");
  assert.equal(found(["https://hr.example/form", "data:text/html,x#coolto-browser-home:1", a], a), undefined, "through a new start");
  assert.equal(found(["https://x.example/detail?jobAdId=2222222", "https://x.example/detail?jobAdId=1111111"], "https://x.example/detail?jobAdId=1111111"), undefined);
  assert.equal(found(["https://zhipin.example/job_detail/3f1a9c0b2d7e1XB~.html", "https://zhipin.example/job_detail/9e8d7c6b5a4f3YC~.html"],
    "https://zhipin.example/job_detail/9e8d7c6b5a4f3YC~.html?lid=1"), undefined);
});

test("another job is told apart also by a short number, by its name, and behind a link that leads to another site", () => {
  const detail = "https://hr.example/career/detail";
  assert.equal(found([`${detail}?id=6`, `${detail}?id=5`], `${detail}?id=5`), undefined);
  assert.equal(found([`${detail}/apply?id=5`, `${detail}?id=5`], `${detail}?id=5`), "a");
  assert.equal(found([`${detail}?id=5&step=2`, `${detail}?id=5`], `${detail}?id=5`), "a");
  const named = "https://acme.example/careers/product-manager";
  assert.equal(found(["https://acme.example/careers/designer", named], named), undefined);
  assert.equal(found(["https://acme.example/careers/apply-now", named], named), "a");
  const short = "https://go.example/x1";
  assert.equal(found(["https://hr.example/job/5/apply", "https://hr.example/job/5", short], short), "a");
  assert.equal(found(["https://hr.example/job/6", "https://hr.example/job/5", short], short), undefined);
  assert.equal(found(["https://hr.example/apply/step-2", "https://hr.example/apply/step-1", short], short), "a");
});

test("the number of the company is not the number of the job", () => {
  const site = "https://app.mokahr.example/campus-recruitment/acme/140576";
  const [one, two] = ["5d1c0f0e-1111-4222-8333-444455556666", "99990f0e-1111-4222-8333-444455556666"];
  assert.equal(found([`${site}#/job/${two}/apply`], `${site}#/job/${one}`), undefined);
  assert.equal(found([`${site}#/job/${one}/apply`], `${site}#/job/${one}`), "a");
  assert.equal(found(["https://y.example/company/1234567/job/cd34/apply"], "https://y.example/company/1234567/job/ab12"), undefined);
});
