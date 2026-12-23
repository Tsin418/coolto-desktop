// v-roving on the status filter of the material library. The list itself is drawn
// inside a ".popover", and the directive leaves everything inside a popover alone.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { vRoving } from "../src/desktop/renderer/src/lib/roving-list.js";

/** A small element tree with real selector matching for classes, attributes and tag names. */
class El {
  public tabIndex = 0;
  public parent: El | undefined;
  public readonly tagName: string;
  readonly #listeners: Array<[string, (event: unknown) => void]> = [];
  public constructor(tag: string, public readonly attributes: Record<string, string> = {}, public readonly children: El[] = []) {
    this.tagName = tag.toUpperCase();
    for (const child of children) child.parent = this;
  }
  public all(): El[] { return this.children.flatMap((child) => [child, ...child.all()]); }
  public contains(other: El): boolean { return other === this || this.all().includes(other); }
  public getAttribute(name: string): string | null { return this.attributes[name] ?? null; }
  public getClientRects(): number[] { return [1]; }
  public matches(selector: string): boolean {
    return selector.split(",").map((part) => part.trim()).some((part) => {
      const attribute = /^\[([\w-]+)(?:=['"]?([^'"\]]*)['"]?)?\]$/u.exec(part);
      if (attribute) return attribute[2] === undefined ? attribute[1]! in this.attributes : this.attributes[attribute[1]!] === attribute[2];
      if (part.startsWith(".")) return (this.attributes.class ?? "").split(" ").includes(part.slice(1));
      return this.tagName === part.toUpperCase();
    });
  }
  public closest(selector: string): El | null { return this.matches(selector) ? this : this.parent?.closest(selector) ?? null; }
  public querySelectorAll(selector: string): El[] { return this.all().filter((node) => node.matches(selector)); }
  public addEventListener(name: string, listener: (event: unknown) => void): void { this.#listeners.push([name, listener]); }
  public emit(name: string, event: object): void { for (const [type, listener] of this.#listeners) if (type === name) listener(event); }
}

/** The options as MaterialLibraryStatusFilter.vue draws them; `inPopover` is the real case. */
function filter(inPopover: boolean) {
  let focused: El | undefined;
  const options = ["all", "ready", "failed", "expired"].map((value, index) =>
    new El("button", { type: "button", role: "option", "aria-selected": String(index === 0), "data-value": value }));
  const list = new El("div", { class: "material-status-filter-options", role: "listbox" }, options);
  const outer = new El("div", { class: inPopover ? "popover repository-filter-popover material-status-filter-popover" : "page", role: "dialog" }, [list]);
  for (const node of outer.all()) Object.assign(node, { focus: () => { focused = node; list.emit("focusin", { target: node }); } });
  vRoving.mounted(list, { value: "[role=option]" });
  const press = (key: string) => {
    let prevented = false;
    list.emit("keydown", { key, target: focused, defaultPrevented: false, preventDefault: () => { prevented = true; } });
    return prevented;
  };
  return {
    options, press, focused: () => focused?.attributes["data-value"],
    stops: () => options.filter((node) => node.tabIndex === 0).map((node) => node.attributes["data-value"]),
  };
}

test("the template is as modelled here: the list with the directive lies in a .popover", () => {
  const source = readFileSync("src/desktop/renderer/src/material/MaterialLibraryStatusFilter.vue", "utf8");
  assert.match(source, /class="popover repository-filter-popover material-status-filter-popover"[\s\S]*?v-roving="'\[role=option\]'"/u);
});

test("control: outside a popover the same list is one Tab stop and the arrows move", () => {
  const { options, press, stops, focused } = filter(false);
  assert.deepEqual(stops(), ["all"]);
  (options[0] as El & { focus(): void }).focus();
  assert.equal(press("ArrowDown"), true);
  assert.equal(focused(), "ready");
});

test("the status filter of the material library is one Tab stop and the arrows move", () => {
  const { options, press, stops, focused } = filter(true);
  const tabStops = stops();
  (options[0] as El & { focus(): void }).focus();
  const arrowTaken = press("ArrowDown");
  assert.deepEqual({ tabStops, arrowTaken, focusAfterArrowDown: focused() },
    { tabStops: ["all"], arrowTaken: true, focusAfterArrowDown: "ready" });
});
