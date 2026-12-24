// "Add job" dialog. A link is being read (network, seconds); the user does not wait
// and pastes the description instead. The answer of the page then lands in the form.
import assert from "node:assert/strict";
import test from "node:test";

import { fakePage, type FakeNode, loadComponent, mountSfc, registerSfc, settle } from "./support/tracker-sfc.js";

registerSfc(["JobRepositoryJdDialog", "JdSourceHelp", "JdPicture", "JdPartChoices"]);

const LINK = "https://careers.fieldmoss.io/jobs/7";
const PAGE = {
  sourceUrl: LINK, title: "Data Engineer", company: "Fieldmoss", location: "Utrecht",
  rawText: "Data Engineer\nFieldmoss\nRequirements\n- SQL", required: ["SQL"], preferred: [],
};
const OWN = "公司：青橙数科\n岗位：数据分析师\n任职要求：\n1、熟悉 SQL";

let root!: FakeNode;
// The renderer keeps the first `window.coolto` it sees, so each test replaces the answer only.
let answer: (url: string) => Promise<unknown> = async () => PAGE;

async function open(t: { after(run: () => void): void }, readJobPage: (url: string) => Promise<unknown>) {
  answer = readJobPage;
  (globalThis as any).window = Object.assign((globalThis as any).window ?? {}, fakePage(() => root).window);
  (globalThis as any).window.coolto ??= { jobAssets: { readJobPage: (url: string) => answer(url) } };
  const Dialog = await loadComponent("JobRepositoryJdDialog");
  const saved: any[][] = [];
  const view = mountSfc(Dialog, { onSave: (...input: any[]) => { saved.push(input); } });
  root = view.root;
  t.after(() => view.unmount());
  await settle();
  const button = (label: string) => root.byTag("button").find((node) => node.text.includes(label));
  return {
    saved, button,
    press: async (label: string) => { button(label)!.props.onClick({}); await settle(); await settle(); },
    submit: () => { root.byTag("form")[0]!.props.onSubmit({ preventDefault() { /* as a browser */ } }); },
    paste: async (text: string) => {
      const area = root.byTag("textarea")[0]! as FakeNode & Record<string, unknown>;
      Object.assign(area, { selectionStart: 0, selectionEnd: area.value.length });
      area.props.onPaste({ target: area });
      area.type(text);
      await new Promise((resolve) => { setTimeout(resolve, 5); });
      await settle();
    },
  };
}

test("a page that answers after the user pasted the description does not replace what was pasted", async (t) => {
  let arrive!: (page: unknown) => void;
  const dialog = await open(t, () => new Promise((resolve) => { arrive = resolve; }));
  await dialog.paste(LINK);
  await dialog.press("读取这个链接");
  // Still reading: the user pastes the text of another job over the link.
  await dialog.paste(OWN);
  assert.equal(root.byTag("textarea")[0]!.value, OWN, "control: the pasted text is in the form");
  arrive(PAGE);
  await settle(); await settle();
  dialog.submit();
  const [input] = dialog.saved[0]!;
  assert.deepEqual({ text: input.rawText, title: input.title, company: input.company },
    { text: OWN, title: "数据分析师", company: "青橙数科" });
});

test("a page that fails after the user pasted the description says nothing about the form", async (t) => {
  let fail!: (error: Error) => void;
  const dialog = await open(t, () => new Promise((_resolve, reject) => { fail = reject; }));
  await dialog.paste(LINK);
  await dialog.press("读取这个链接");
  await dialog.paste(OWN);
  fail(new Error("这个页面要登录后才能看。请在内置浏览器登录后打开，或直接粘贴正文"));
  await settle(); await settle();
  assert.doesNotMatch(root.text, /登录后才能看/u, "the link is no longer in the form");
  assert.equal(dialog.button("在内置浏览器打开"), undefined);
});
