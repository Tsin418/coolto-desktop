import assert from "node:assert/strict";
import test from "node:test";

import { createSubmissionApprovalDraft } from "../src/agent-task/submission-approval.js";
import { BrowserChoiceWatcher } from "../src/desktop/main/browser/browser-choice-watcher.js";
import { buildClickScript } from "../src/desktop/main/browser/browser-writer-actions.js";
import { miniPage, type MiniElement, type MiniNode } from "./support/mini-dom.js";

// An answer button is recorded, and shown for approval, as the text it carries.

const el = (tag: string, attrs: Record<string, string> = {}, ...children: (MiniNode | string)[]): MiniNode => (
  { tag, attrs, children });

/** The page marks what is pressed and takes the mark off the other one. */
const picks = (_event: unknown, pressed: MiniElement) => {
  for (const item of pressed.parentElement!.children) item.setAttribute("class", item === pressed ? "_active" : "");
};

/** Yes/No answers; the chosen one is marked by its class. `tag` is what the page builds them from. */
function yesNo(tag: "button" | "div") {
  const attrs = tag === "button" ? { type: "button" } : { role: "button" };
  const page = miniPage(el("div", {}, el("div", {}, "Do you require visa sponsorship?"),
    el("div", {}, { ...el(tag, { ...attrs, "data-fill-id": "yes" }, "Yes"), on: { click: picks } },
      el(tag, { ...attrs, "data-fill-id": "no", class: "_active" }, "No"))));
  // mini-dom gives every element a `value`. A browser does not: a <div> has none, and a <button>
  // has one that is "" unless the page sets the attribute (HTMLButtonElement.value).
  for (const item of page.document.querySelectorAll("*")) {
    if (item.tagName === "BUTTON") item.value = "";
    else if (item.tagName !== "INPUT" && item.tagName !== "TEXTAREA") delete item.value;
  }
  const contents = { executeJavaScript: async (script: string) => page.run<unknown>(script) };
  const click = () => new BrowserChoiceWatcher().around(contents as never, "tab-1", "yes",
    async () => { page.run(buildClickScript("yes", "click")); });
  return { click };
}

test("control: an answer built from <div role=button> is recorded as what it says", async () => {
  const picked = await yesNo("div").click();
  assert.deepEqual(picked?.meta, { elementType: "choice", label: "Do you require visa sponsorship?", valueBefore: "No", valueAfter: "Yes" });
});

test("an answer built from a real <button> is recorded as what it says", async () => {
  const picked = await yesNo("button").click();
  assert.equal(picked?.meta.label, "Do you require visa sponsorship?");
  assert.equal(picked?.meta.valueBefore, "No");
  assert.equal(picked?.meta.valueAfter, "Yes");
});

test("the card that asks for the final approval shows the answer, not an empty one", async () => {
  const picked = await yesNo("button").click();
  const draft = createSubmissionApprovalDraft({ id: "s", submitBy: "user", company: "C", role: "R", resumeTitle: "T",
    targetUrl: "https://jobs.example/apply" } as never, [picked!.meta]);
  assert.deepEqual(draft.preview?.items?.[0]?.fields, [{ label: "Do you require visa sponsorship?", value: "Yes" }]);
});
