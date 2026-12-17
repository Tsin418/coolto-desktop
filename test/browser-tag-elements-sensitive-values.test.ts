import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";

import { buildTagElementsScript } from "../src/desktop/main/browser/browser-writer-scripts.js";

// browser_tag_elements returns these summaries verbatim to the model and the tool result is
// persisted with the conversation, so password / OTP / card values must never be included.
interface ElementSpec {
  tag: string;
  attrs?: Record<string, string>;
  value?: string;
  label?: string;
  text?: string;
  editable?: boolean;
}

interface Summary { label: string; text: string; inputType?: string; currentValue?: string }

function runTagScript(specs: ElementSpec[]): Summary[] {
  class FakeElement {
    readonly tagName: string;
    readonly attrs: Map<string, string>;
    readonly isContentEditable: boolean;
    readonly innerText: string;
    readonly textContent: string;
    readonly shadowRoot = null;
    readonly parentElement = null;
    ownerDocument: unknown;
    type?: string;
    value?: string;
    constructor(spec: ElementSpec) {
      this.tagName = spec.tag.toUpperCase();
      this.attrs = new Map(Object.entries(spec.attrs ?? {}));
      this.isContentEditable = spec.editable === true;
      this.innerText = spec.text ?? "";
      this.textContent = spec.text ?? "";
      if (this.tagName === "INPUT") this.type = (this.attrs.get("type") ?? "text").toLowerCase();
      if (spec.value !== undefined) this.value = spec.value;
    }
    get id(): string { return this.attrs.get("id") ?? ""; }
    getAttribute(name: string): string | null { return this.attrs.get(name) ?? null; }
    setAttribute(name: string, value: string): void { this.attrs.set(name, String(value)); }
    hasAttribute(name: string): boolean { return this.attrs.has(name); }
    closest(): null { return null; }
    getBoundingClientRect() { return { width: 120, height: 24 }; }
  }
  const elements = specs.map((spec) => new FakeElement(spec));
  const labels = new Map(specs.filter((spec) => spec.label && spec.attrs?.id)
    .map((spec) => [spec.attrs!.id!, spec.label!] as const));
  const document = {
    defaultView: {
      HTMLElement: FakeElement,
      getComputedStyle: () => ({ visibility: "visible", display: "inline-block" }),
    },
    querySelector(selector: string) {
      const id = /^label\[for="(.+)"\]$/u.exec(selector)?.[1];
      const text = id ? labels.get(id) : undefined;
      return text ? { innerText: text } : null;
    },
    querySelectorAll: () => elements,
  };
  for (const element of elements) element.ownerDocument = document;
  const result = vm.runInNewContext(buildTagElementsScript(200), {
    document, CSS: { escape: (value: string) => value },
  }) as Summary[];
  return JSON.parse(JSON.stringify(result)) as Summary[];
}

const SECRETS = ["S3cret-Passw0rd", "845201", "4111111111111111", "hunter2-typed", "Sh0wn-Pass"];

test("tag elements omits password, OTP and card values but keeps ordinary values", () => {
  const result = runTagScript([
    { tag: "input", attrs: { id: "email", name: "email" }, label: "Email", value: "me@example.com" },
    { tag: "input", attrs: { id: "pw", type: "password", name: "pw" }, value: "S3cret-Passw0rd" },
    { tag: "input", attrs: { id: "shown", type: "text", name: "password" }, value: "Sh0wn-Pass" },
    { tag: "input", attrs: { id: "otp", name: "code", autocomplete: "one-time-code" }, value: "845201" },
    { tag: "input", attrs: { id: "card", autocomplete: "billing cc-number" }, value: "4111111111111111" },
    { tag: "input", attrs: { id: "sms" }, label: "短信验证码", value: "845201" },
    { tag: "div", attrs: { "aria-label": "密码" }, editable: true, text: "hunter2-typed" },
    { tag: "input", attrs: { type: "submit", name: "otp_submit" }, value: "Verify" },
  ]);
  const serialized = JSON.stringify(result);
  for (const secret of SECRETS) assert.equal(serialized.includes(secret), false, `${secret} leaked: ${serialized}`);
  assert.equal(result[0]?.currentValue, "me@example.com");
  assert.equal(result[1]?.inputType, "password");
  for (const index of [1, 2, 3, 4, 5, 6]) assert.equal(result[index]?.currentValue, undefined, `field ${index}`);
  assert.equal(result[6]?.label, "密码");
  assert.equal(result[7]?.currentValue, "Verify", "button captions are not treated as secrets");
});

test("tag elements collapses whitespace in element text without eating the letter s", () => {
  const [button] = runTagScript([{ tag: "button", value: "", text: "Save   business\n settings" }]);
  assert.equal(button?.text, "Save business settings");
});
