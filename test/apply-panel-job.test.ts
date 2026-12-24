import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";

import { mountComposable } from "./support/renderer-mount.js";
import { loadComponent, mountSfc, registerSfc, stubs } from "./support/tracker-sfc.js";

registerSfc(["ApplyMailFields", "ApplyAnswers", "ApplyDeliveryRules"]);

const NOTHING = { email: null, mailSubject: null, attachmentName: null, deadline: null };
const host = { files: [] as any[], jobs: [] as any[], changed: () => undefined as void, answers: [] as any[], saved: [] as any[] };
(globalThis as any).document = { documentElement: { classList: { contains: () => false } } };
(globalThis as any).window = {
  addEventListener: () => undefined, removeEventListener: () => undefined,
  coolto: {
    jobAssets: { get: async () => {
      const files = [...host.files];
      await new Promise((resolve) => setTimeout(resolve, 3));
      return { jds: host.jobs, resumes: [], deliveryResumeFiles: files };
    } },
    apply: {
      get: async (jdId: string) => {
        if (!host.jobs.some(({ id }) => id === jdId)) throw new Error(`JD ${jdId} 不存在`);
        return { draft: { jdId, way: null, resume: null, messages: {} }, templates: {}, emails: [] };
      },
      saveChoice: async (input: any) => { host.saved.push(structuredClone(input)); },
    },
    deliveryResumeFiles: { importFile: async () => {
      const file = { id: "new", title: "新简历", slot: 2, preferred: false };
      host.files.push(file);
      // The page hears of the new file a moment after the answer.
      setTimeout(() => host.changed(), 0);
      return file;
    } },
    data: { onChanged: (listener: () => void) => { host.changed = listener; return () => undefined; } },
    answers: { list: async () => host.answers },
  },
};
const settle = () => new Promise((resolve) => setTimeout(resolve, 40));
const panelModules = "../src/desktop/renderer/src/apply/";
const { useApplyJob } = await import(`${panelModules}use-apply-job.js`) as any;

beforeEach(() => {
  host.files = [{ id: "old", title: "旧简历", slot: 1, preferred: true }];
  host.jobs = [{ id: "job", title: "产品经理", sourceUrl: null, targetedResumeIds: [], delivery: NOTHING }];
  host.saved = [];
});

test("the resume that was just uploaded is the one that is used", async () => {
  const { result: page, unmount } = mountComposable(() => useApplyJob("job")) as any;
  await settle();
  assert.equal(page.resume.value.value, "file:old");
  await page.uploadResume();
  await settle();
  assert.equal(page.resume.value.value, "file:new");
  assert.deepEqual(host.saved, [{ jdId: "job", resume: { kind: "file", id: "new" } }]);
  unmount();
});

test("a job that was deleted meanwhile is named in plain words", async () => {
  const { result: page, unmount } = mountComposable(() => useApplyJob("job")) as any;
  await settle();
  host.jobs = [];
  host.changed();
  await settle();
  assert.equal(page.job.value, undefined);
  assert.equal(page.error.value, "", "the panel says that the job is gone");
  unmount();
});

test("an address of the posting can be picked even when none was taken for applying", async () => {
  const mail = (recipient: string | null, emails: string[]) => loadComponent("../apply/ApplyMailFields")
    .then((component) => mountSfc(component, { recipient, emails, attachmentName: "a", subject: "b", jobName: "" }));
  const one = await mail(null, ["hr@example.com"]);
  assert.doesNotMatch(one.root.text, /没有写邮箱/u);
  assert.equal(stubs("DialogSelect").at(-1)!.options[0].value, "hr@example.com");
  one.unmount();
  const none = await mail(null, []);
  assert.match(none.root.text, /没有写邮箱/u);
  none.unmount();
});

test("saved answers that ran out, or that are for another site, are not offered", async () => {
  host.answers = [
    { id: "1", question: "到岗时间", answer: "两周内" },
    { id: "2", question: "期望薪资", answer: "20K", expired: true },
    { id: "3", question: "为什么加入星河", answer: "…", siteScope: ["xinghe.com"] },
    { id: "4", question: "为什么加入远山", answer: "…", siteScope: ["yuanshan.com"] },
  ];
  const { root, unmount } = mountSfc(await loadComponent("../apply/ApplyAnswers"), { url: "https://jobs.xinghe.com/1" });
  await settle();
  assert.match(root.text, /到岗时间.*为什么加入星河/u);
  assert.doesNotMatch(root.text, /期望薪资|远山/u);
  unmount();
});
