import assert from "node:assert/strict";
import test from "node:test";

import { arrowKeysThroughResume } from "../src/desktop/renderer/src/resume-workspace/resume-arrow-keys.js";

/** One line of the page: a heading to read, or a text to edit with a handle beside it. */
function page(kinds: string) {
  const listeners = new Map<string, (event: any) => void>();
  let focused: any;
  let caret = { top: 0, bottom: 10, height: 10 };
  const document = {
    getSelection: () => ({ isCollapsed: true, rangeCount: 1, selectAllChildren() {}, collapseToEnd() {},
      getRangeAt: () => ({ getClientRects: () => [caret] }) }),
    // Every text has two lines, from 0 to 10 and from 10 to 20.
    createRange: () => ({ selectNodeContents() {}, getClientRects: () => [{ top: 0, bottom: 10 }, { top: 10, bottom: 20 }] }),
  };
  const places = [...kinds].map((kind, index) => {
    const handle = kind === "e" ? { name: `handle${index}`, tabIndex: 0 } : null;
    const place: any = { name: `${kind}${index}`, tabIndex: 0, handle, ownerDocument: document,
      isContentEditable: kind === "e", contentEditable: kind === "e" ? "true" : "inherit",
      contains: (other: unknown) => other === place, closest: () => ({ querySelector: () => handle }) };
    place.focus = () => { focused = place; listeners.get("focusin")!({ target: place }); };
    return place;
  });
  const root: any = {
    querySelectorAll: (selector: string) => selector.includes("handle")
      ? places.flatMap(({ handle }) => handle ?? []) : places,
    addEventListener: (name: string, listener: (event: any) => void) => listeners.set(name, listener),
  };
  const refresh = arrowKeysThroughResume(root);
  refresh();
  const press = (key: string, more: object = {}) => listeners.get("keydown")!({ key, keyCode: 0, target: focused,
    preventDefault() {}, ...more });
  return { places, press, refresh, at: () => focused.name, line: (top: number) => { caret = { top, bottom: top + 10, height: 10 }; },
    stops: () => places.flatMap((place) => [place, place.handle ?? []].flat()).filter((node) => node.tabIndex === 0)
      .map((node) => node.name) };
}

// The preview of a full page took 55 to 75 Tab presses to get past.
test("the resume preview is one place in the Tab order, with the handle beside it", () => {
  const { places, stops } = page("lelee");
  assert.deepEqual(stops(), ["l0"]);
  places[3].focus();
  assert.deepEqual(stops(), ["e3", "handle3"]);
});

test("the arrows go from place to place, in a text only from its last and first line", () => {
  const { places, press, at, line } = page("lel");
  places[0].focus();
  press("ArrowDown");
  assert.equal(at(), "e1");
  press("ArrowDown");
  assert.equal(at(), "e1");
  line(10);
  press("ArrowDown");
  assert.equal(at(), "l2");
  press("ArrowUp");
  press("ArrowUp");
  assert.equal(at(), "e1");
  line(0);
  press("ArrowUp");
  assert.equal(at(), "l0");
});

test("the arrows choose words while an input method is open, and select text with Shift", () => {
  const { places, press, at } = page("ll");
  places[0].focus();
  press("ArrowDown", { isComposing: true });
  press("ArrowDown", { keyCode: 229 });
  press("ArrowDown", { shiftKey: true });
  assert.equal(at(), "l0");
});

test("a page that is drawn again with fewer lines keeps a Tab stop", () => {
  const { places, refresh, stops } = page("lll");
  places[2].focus();
  places.length = 1;
  refresh();
  assert.deepEqual(stops(), ["l0"]);
});
