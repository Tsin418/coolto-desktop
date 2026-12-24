import assert from "node:assert/strict";
import test from "node:test";

import type { JobPageLink } from "../src/jd/page/job-page-types.js";
import { saveJobLinks } from "../src/jd/page/save-job-links.js";
import { fakePage, type FakeNode, loadComponent, mountSfc, registerSfc, settle } from "./support/tracker-sfc.js";

registerSfc(["JobRepositoryJdDialog", "JdSourceHelp", "JdPicture", "JdPartChoices", "JdBatchChoices"]);

const LIST = "https://careers.fieldmoss.io/jobs";
const jobs: JobPageLink[] = ["Fitter", "Planner", "Welder", "Clerk"].map((title, at) => ({ title, url: `${LIST}/${at + 1}`, company: "Fieldmoss", location: "Utrecht" }));
const page = (url: string) => {
  const title = jobs.find((job) => job.url === url)!.title;
  return { sourceUrl: url, title, company: "", location: "", rawText: `${title}\nRequirements\n- SQL`, required: ["SQL"], preferred: [] };
};

function library() {
  const saved: any[] = [];
  const waiting = new Map<string, any>();
  return { saved, api: {
    prepareJdCreate: async (next: any) => {
      const id = `p${waiting.size}`;
      waiting.set(id, next);
      const twin = saved.findIndex((jd) => jd.sourceUrl === next.sourceUrl);
      return { id, duplicate: twin < 0 ? null : { jdId: `jd${twin}`, reason: "same_url" } } as any;
    },
    executeJdProposal: async (id: string) => { saved.push(waiting.get(id)); return { jdId: `jd${saved.length - 1}` } as any; },
  } };
}

test("the ticked jobs of a list are saved together, and the result says what happened", async (t) => {
  let root!: FakeNode;
  const store = library();
  store.saved.push({ sourceUrl: `${LIST}/4` });
  (globalThis as any).window = Object.assign((globalThis as any).window ?? {}, fakePage(() => root).window);
  let broken = true;
  (globalThis as any).window.coolto = { jobAssets: { ...store.api,
    get: async () => ({ jds: store.saved }),
    readJobPage: async (url: string) => {
      if (url === LIST) return { sourceUrl: "", title: "", company: "", location: "", rawText: "", required: [], preferred: [], jobs };
      if (url.endsWith("/2") && broken) throw new Error("Error invoking remote method 'x': Error: 网页已不存在");
      return page(url);
    },
  } };
  const Dialog = await loadComponent("JobRepositoryJdDialog");
  let reloaded = 0;
  const view = mountSfc(Dialog, { onListed: () => { reloaded += 1; } });
  root = view.root;
  t.after(() => view.unmount());
  await settle();
  const press = async (label: string) => { root.byTag("button").find((node) => node.text.includes(label))!.props.onClick({}); await settle(); await settle(); await settle(); };
  const boxes = () => root.byTag("input").filter((node) => node.props.type === "checkbox");
  const area = root.byTag("textarea")[0]!;
  area.type(LIST);
  await settle();
  await press("读取这个链接");
  assert.deepEqual(boxes().map((box) => Boolean(box.props.disabled)), [false, false, false, false, true], "the saved one cannot be ticked");
  assert.match(root.text, /Fieldmoss · Utrecht/u);
  boxes()[0]!.props.onChange({});
  await settle();
  await press("保存选中的 3 个");
  assert.deepEqual(store.saved.slice(1).map(({ title, company }) => [title, company]), [["Fitter", "Fieldmoss"], ["Welder", "Fieldmoss"]]);
  assert.match(root.text, /已保存 2 个，1 个没有存上：网页已不存在/u);
  assert.equal(reloaded, 1);
  broken = false;
  await press("保存选中的 1 个");
  assert.equal(store.saved.length, 4, "what failed stays ticked and can be tried again");
  assert.match(root.text, /已保存 1 个/u);
});

test("a job that is there already is not saved twice, and one name for two jobs is no repetition", async () => {
  const forms: any[] = [];
  const reasons = ["same_url", "same_title_company", null, "same_text"];
  const results = await saveJobLinks(jobs, {
    read: async (url) => page(url),
    prepare: async (form) => { const reason = reasons[jobs.findIndex((job) => job.url === form.sourceUrl)]; return { id: form.title, duplicate: reason ? { jdId: "old", reason } : null } as any; },
    execute: async (id) => { forms.push(id); return { jdId: id }; },
  });
  assert.deepEqual(forms.sort(), ["Planner", "Welder"]);
  assert.deepEqual(results.map(({ url, state }) => `${url.at(-1)} ${state}`).sort(), ["1 known", "2 saved", "3 saved", "4 known"]);
});

test("no more than two pages are read at a time, and closing the dialog ends it", async () => {
  let running = 0, most = 0, read = 0;
  const ports = {
    read: async (url: string) => { running += 1; read += 1; most = Math.max(most, running); await new Promise((resolve) => { setTimeout(resolve, 5); }); running -= 1; return page(url); },
    prepare: async () => ({ id: "p", duplicate: null }) as any, execute: async () => ({ jdId: "x" }),
  };
  await saveJobLinks(jobs, ports);
  assert.deepEqual([most, read], [2, 4]);
  read = 0;
  await saveJobLinks(jobs, { ...ports, stopped: () => read >= 2 });
  assert.equal(read, 2);
});
