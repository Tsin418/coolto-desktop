import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";

import "./support/browser-electron-stub.js";

const { BrowserPageOperatorImpl } = await import("../src/desktop/main/browser/browser-page-operator.js");
const { BrowserWriteAccessGate } = await import("../src/desktop/main/browser/browser-write-access-gate.js");
const { performAgentKeypress } = await import("../src/desktop/main/browser/browser-agent-interactions.js");

/** Just enough DOM for the field descriptor script; every other page script is only recorded. */
class El {
  readonly tagName: string;
  readonly children: El[] = [];
  parentElement: El | null = null;
  ownerDocument!: Doc;
  readonly isContentEditable: boolean;
  constructor(tag: string, readonly attrs: Record<string, string> = {}, content: Array<El | string> = []) {
    this.tagName = tag.toUpperCase();
    this.isContentEditable = "contenteditable" in attrs;
    this.#text = content.filter((item) => typeof item === "string").join(" ");
    for (const item of content) if (item instanceof El) { item.parentElement = this; this.children.push(item); }
  }
  readonly #text: string;
  get id() { return this.attrs.id ?? ""; }
  get name() { return this.attrs.name ?? ""; }
  get type() { return this.attrs.type ?? "text"; }
  get value() { return this.attrs.value ?? ""; }
  get text() { return this.innerText; }
  get options() { return this.querySelectorAll("option"); }
  get innerText(): string { return [this.#text, ...this.children.map((item) => item.innerText)].join(" ").trim(); }
  get textContent(): string { return this.innerText; }
  get control(): El | null {
    if (this.attrs.for) return this.ownerDocument.getElementById(this.attrs.for);
    return this.querySelectorAll("input,select,textarea")[0] ?? null;
  }
  get labels(): El[] | undefined {
    if (!["INPUT", "SELECT", "TEXTAREA"].includes(this.tagName)) return undefined;
    return this.ownerDocument.querySelectorAll("label").filter((item) => item.control === this);
  }
  getAttribute(name: string) { return this.attrs[name] ?? null; }
  matches(selector: string): boolean {
    return selector.split(",").some((part) => {
      const [, tag, rest] = /^([a-z]*)(.*)$/iu.exec(part.trim())!;
      const attrs = [...rest!.matchAll(/\[([\w-]+)(?:="([^"]*)")?\]/gu)];
      return (!tag || tag.toUpperCase() === this.tagName) && attrs.every(([, name, value]) =>
        value === undefined ? name! in this.attrs : this.attrs[name!] === value);
    });
  }
  closest(selector: string): El | null {
    return this.matches(selector) ? this : this.parentElement?.closest(selector) ?? null;
  }
  querySelectorAll(selector: string): El[] {
    return this.children.flatMap((item) =>
      [...(selector === "*" || item.matches(selector) ? [item] : []), ...item.querySelectorAll(selector)]);
  }
  querySelector(selector: string) { return this.querySelectorAll(selector)[0] ?? null; }
  getRootNode() { return this.ownerDocument; }
}
class Doc {
  activeElement: El;
  constructor(readonly body: El) {
    this.activeElement = body;
    for (const item of [body, ...body.querySelectorAll("*")]) item.ownerDocument = this;
  }
  querySelectorAll(selector: string) { return this.body.querySelectorAll(selector); }
  getElementById(id: string) { return this.querySelectorAll("*").find((item) => item.id === id) ?? null; }
}

const el = (tag: string, attrs: Record<string, string> = {}, ...content: Array<El | string>) =>
  new El(tag, attrs, content);
const radio = (fill: string, label: string) =>
  el("label", {}, el("input", { "data-fill-id": fill, type: "radio", name: "q7", value: fill }), label);

function page() {
  return new Doc(el("body", {},
    el("label", { for: "e" }, "Email"), el("input", { id: "e", "data-fill-id": "email" }),
    el("label", { for: "b" }, "出生日期"), el("input", { id: "b", "data-fill-id": "dob" }),
    el("input", { name: "nationalId", "data-fill-id": "nid" }),
    el("label", {}, "Current salary", el("input", { "data-fill-id": "salary" })),
    el("label", {}, "Expected salary", el("input", { "data-fill-id": "expected" })),
    el("select", { "data-fill-id": "sex" }, el("option", {}, "请选择"), el("option", {}, "男"), el("option", {}, "女")),
    el("fieldset", {}, el("legend", {}, "Do you have a disability?"), radio("yes", "Yes"), radio("no", "No")),
    el("div", { role: "combobox", "aria-label": "Ethnicity", "aria-controls": "opts", "data-fill-id": "combo" }),
    el("ul", { role: "listbox", id: "opts" }, el("li", { role: "option", "data-fill-id": "opt" }, "Asian")),
    el("div", { role: "radiogroup", "aria-label": "Gender" },
      el("button", { type: "button", "data-fill-id": "female" }, "Female"),
      el("button", { type: "button", "data-fill-id": "next" }, "Continue later")),
    el("a", { href: "/jobs/veterans", "data-fill-id": "link" }, "Veterans Affairs Officer"),
  ));
}

function harness(clicked: { role?: string; text?: string } = {}) {
  const document = page();
  const writes: string[] = [];
  const keys: string[] = [];
  const contents = {
    isDestroyed: () => false,
    sendInputEvent: (event: { type: string; keyCode: string }) => {
      if (event.type === "keyDown") keys.push(event.keyCode);
    },
    executeJavaScript: async (script: string) => {
      if (script.includes("autocomplete: attr(")) {
        const value = vm.runInNewContext(script, { document });
        return value === null ? null : JSON.parse(JSON.stringify(value));
      }
      if (script.includes("typeof el.focus")) {
        const fill = /findEl\("([^"]+)"\)/u.exec(script)![1]!;
        document.activeElement = document.querySelectorAll(`[data-fill-id="${fill}"]`)[0]!;
        return true;
      }
      if (script.includes("inForm:")) {
        return { tagName: "DIV", type: null, typeAttribute: null, role: clicked.role ?? null, ariaLabel: "", text: clicked.text ?? "",
          value: "", name: "", id: "", testId: "", title: "", href: "", className: "", download: false, inForm: false };
      }
      if (/valueBefore|target\.click\(\)/u.test(script)) {
        const fill = /findEl\("([^"]+)"\)/u.exec(script)?.[1];
        if (fill) writes.push(fill);
      }
      return { ok: true };
    },
  };
  const operator = new BrowserPageOperatorImpl(
    new BrowserWriteAccessGate(),
    { resolve: () => ({ tabId: "tab-1", origin: "https://jobs.example", webContents: contents }) as never },
    { start: async () => undefined }, { onGranted() {}, onRevoked() {} }, { pick: async () => [] },
  );
  operator.grantWriteAccess("user approved");
  return { operator, contents: contents as never, document, writes, keys };
}

const REFUSED = /sensitive_field.*用户本人填写/u;

test("filling, selecting or checking a personal field is refused by the host", async () => {
  const { operator, writes } = harness();
  await assert.rejects(operator.fillField("dob", "1990-01-01"), REFUSED);
  await assert.rejects(operator.fillField("nid", "110101199001011234"), REFUSED);
  await assert.rejects(operator.fillField("salary", "30k"), REFUSED);
  await assert.rejects(operator.selectOption("sex", "女"), REFUSED);
  await assert.rejects(operator.setChecked("no", true), REFUSED);
  assert.deepEqual(writes, []);
  assert.deepEqual(operator.getFillLog(), []);
});

test("clicking a custom answer to a personal question is refused too", async () => {
  const { operator, writes } = harness();
  for (const fillId of ["yes", "combo", "opt", "female", "dob"]) {
    await assert.rejects(operator.clickElement(fillId), REFUSED, fillId);
  }
  assert.deepEqual(writes, []);
});

test("typing into a personal field is refused, leaving it is not", async () => {
  const { contents, document, keys } = harness();
  await assert.rejects(performAgentKeypress(contents, { fillId: "dob", key: "1" }), REFUSED);
  // The page, or the user, already focused the field.
  document.activeElement = document.querySelectorAll('[data-fill-id="salary"]')[0]!;
  await assert.rejects(performAgentKeypress(contents, { key: "3" }), REFUSED);
  assert.deepEqual(keys, []);
  await performAgentKeypress(contents, { key: "Tab" });
  assert.deepEqual(keys, ["Tab"]);
});

test("a letter goes into a text field and is never a shortcut of the page", async () => {
  const { contents, document, keys } = harness();
  // On a mail site "e" archives and "#" deletes when no field is active.
  await assert.rejects(performAgentKeypress(contents, { key: "e" }), /快捷键/u);
  await assert.rejects(performAgentKeypress(contents, { fillId: "link", key: "#" }), /快捷键/u);
  assert.deepEqual(keys, []);
  document.activeElement = document.querySelectorAll('[data-fill-id="email"]')[0]!;
  await performAgentKeypress(contents, { key: "e" });
  assert.deepEqual(keys, ["e"]);
});

test("a tick is judged like a click: a page can call its send button a checkbox", async () => {
  const { operator, writes } = harness({ role: "checkbox", text: "立即投递" });
  await assert.rejects(operator.setChecked("next", true), /禁止点击/u);
  assert.deepEqual(writes, []);
});

test("ordinary fields, links and buttons keep working", async () => {
  const { operator, contents, writes, keys } = harness({ text: "展开更多" });
  await operator.fillField("email", "me@example.com");
  await operator.fillField("expected", "40k");
  await operator.clickElement("link");
  await operator.clickElement("next");
  assert.deepEqual(writes, ["email", "expected", "link", "next"]);
  await performAgentKeypress(contents, { fillId: "email", key: "a" });
  assert.deepEqual(keys, ["a"]);
});
