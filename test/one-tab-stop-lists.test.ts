import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";

import { vRoving } from "../src/desktop/renderer/src/lib/roving-list.js";

/** Enough of an element for the directive: a tree, attributes and focus events. */
class Node {
  public tabIndex = 0;
  public parent: Node | undefined;
  public readonly tagName: string;
  readonly #listeners: Array<[string, (event: unknown) => void]> = [];
  public constructor(tag: string, public name: string, public children: Node[] = [],
    private readonly attributes: Record<string, string> = {}, private readonly kind = "") {
    this.tagName = tag.toUpperCase();
    for (const child of children) child.parent = this;
  }
  public all(): Node[] { return this.children.flatMap((child) => [child, ...child.all()]); }
  public contains(other: Node): boolean { return other === this || this.all().includes(other); }
  public getAttribute(name: string): string | null { return this.attributes[name] ?? null; }
  public getClientRects(): number[] { return [1]; }
  public closest(selector: string): Node | null {
    if (this.kind && selector.includes(this.kind)) return this;
    return this.parent?.closest(selector) ?? null;
  }
  public querySelectorAll(selector: string): Node[] {
    if (selector === ".row") return this.all().filter((node) => node.name.startsWith("row"));
    if (selector.startsWith("button")) return this.all().filter((node) => node.tagName === "BUTTON");
    return this.all().filter((node) => node.getAttribute("aria-current") === "true");
  }
  public addEventListener(name: string, listener: (event: unknown) => void): void {
    this.#listeners.push([name, listener]);
  }
  public emit(name: string, event: object): void {
    for (const [type, listener] of this.#listeners) if (type === name) listener(event);
  }
}

function list(current?: number) {
  let focused: Node | undefined;
  const rows = [0, 1, 2, 3].map((index) => new Node("div", `row${index}`, [
    new Node("button", `open${index}`, [], index === current ? { "aria-current": "true" } : {}),
    new Node("button", `more${index}`),
  ]));
  const root = new Node("div", "list", rows);
  for (const node of root.all()) {
    Object.assign(node, { focus: () => { focused = node; root.emit("focusin", { target: node }); } });
  }
  vRoving.mounted(root, { value: ".row" });
  const press = (key: string, more: object = {}) => {
    let prevented = false;
    root.emit("keydown", { key, target: focused, defaultPrevented: false,
      preventDefault: () => { prevented = true; }, ...more });
    return prevented;
  };
  const stops = () => root.all().filter((node) => node.tagName === "BUTTON" && node.tabIndex === 0)
    .map((node) => node.name);
  const node = (name: string) => root.all().find((item) => item.name === name)! as Node & { focus(): void };
  return { root, press, stops, node, focused: () => focused?.name };
}

// A list of forty conversations took more than eighty Tab presses to get past.
test("a list is one row in the Tab order: the chosen one, else the first", () => {
  assert.deepEqual(list().stops(), ["open0", "more0"]);
  assert.deepEqual(list(2).stops(), ["open2", "more2"]);
});

test("the arrows, Home and End go through the rows and take the Tab stop along", () => {
  const { press, stops, node, focused } = list();
  node("open0").focus();
  assert.equal(press("ArrowDown"), true);
  assert.equal(focused(), "open1");
  assert.deepEqual(stops(), ["open1", "more1"]);
  press("End");
  assert.equal(focused(), "open3");
  press("ArrowDown");
  assert.equal(focused(), "open3");
  press("Home");
  assert.equal(focused(), "open0");
  node("more0").focus();
  press("ArrowDown");
  assert.equal(focused(), "more1");
});

test("keys with a modifier and keys of an open menu stay with their owner", () => {
  const { press, node, focused, root } = list();
  node("open0").focus();
  assert.equal(press("ArrowDown", { ctrlKey: true }), false);
  const item = new Node("button", "menuitem", [], {}, "[role='menu']");
  item.parent = node("row0");
  assert.equal(press("ArrowDown", { target: item }), false);
  assert.equal(focused(), "open0");
  assert.equal(root.tabIndex, 0);
});

test("the row that is left when the current one is deleted gets the Tab stop", () => {
  const { root, node, stops } = list();
  node("open3").focus();
  root.children.pop();
  vRoving.updated(root);
  assert.deepEqual(stops(), ["open0", "more0"]);
});

test("every template with the directive imports it", () => {
  const root = "src/desktop/renderer/src/";
  const missing = readdirSync(root, { recursive: true, encoding: "utf8" })
    .filter((name) => name.endsWith(".vue"))
    .filter((name) => {
      const text = readFileSync(root + name, "utf8");
      return text.includes("v-roving") && !/import \{ vRoving \}/u.test(text);
    });
  assert.deepEqual(missing, []);
});
