import assert from "node:assert/strict";
import test from "node:test";
import { nextTick } from "vue";

import { projectJobRepository } from "../src/job-assets/repository-projection.js";
import { repositoryJd } from "./support/job-repository-fixture.js";
import { loadComponent, mountSfc, registerSfc } from "./support/tracker-sfc.js";

registerSfc(["JobRepositoryAssetList"]);

const jds = projectJobRepository({
  jds: Array.from({ length: 100 }, (_, index) => ({ ...repositoryJd(`jd-${index}`), title: `岗位 ${index}` })) as never,
  resumes: [], applications: [],
}).jds;

/** All of 600 saved jobs at once took most of a second to draw. */
test("a long job list shows its first rows, then more while scrolling or with the button", async () => {
  const mounted = mountSfc(await loadComponent("JobRepositoryAssetList"), {
    view: "jobs", jds, resumes: [], deliveryResumeFiles: [], selectedId: jds[0]!.id,
  });
  const rows = () => mounted.root.byClass("repository-asset-row").length;
  assert.equal(rows(), 40);
  assert.match(mounted.root.byClass("repository-list-more")[0]!.text, /60/u);
  mounted.root.byClass("repository-list-more")[0]!.props.onClick();
  await nextTick();
  assert.equal(rows(), 80);
});

test("the chosen job is shown however far down it is", async () => {
  const mounted = mountSfc(await loadComponent("JobRepositoryAssetList"), {
    view: "jobs", jds, resumes: [], deliveryResumeFiles: [], selectedId: jds[70]!.id,
  });
  assert.equal(mounted.root.byClass("repository-asset-row").length, 71);
});
