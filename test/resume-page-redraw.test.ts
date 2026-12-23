import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { rememberPlace } from "../src/desktop/renderer/src/resume-workspace/resume-page-redraw.js";

/** A page of texts, each with the id of its bullet and a drag handle; drawing it makes new nodes. */
function page(ids: string[]) {
  const document: any = { activeElement: "body", getSelection: () => selection };
  const selection: any = { anchorNode: null, anchorOffset: 0, focusNode: null, focusOffset: 0, rangeCount: 1,
    setBaseAndExtent(anchorNode: any, anchorOffset: number, focusNode: any, focusOffset: number) {
      Object.assign(selection, { anchorNode, anchorOffset, focusNode, focusOffset });
    } };
  document.createRange = () => {
    let text = "";
    return { selectNodeContents: (node: any) => { text = node.parts.join(""); },
      setEnd: (node: any, offset: number) => { text = node.owner.parts.slice(0, node.index).join("") + node.data.slice(0, offset); },
      toString: () => text };
  };
  document.createTreeWalker = (owner: any) => { let at = -1; return { nextNode: () => owner.nodes[++at] ?? null }; };
  let stops: any[] = [];
  const root: any = { ownerDocument: document, contains: (node: any) => stops.includes(node), querySelectorAll: () => stops };
  const draw = (next: Array<[string, string[]]>) => {
    document.activeElement = "body";
    stops = next.flatMap(([id, parts]) => [false, true].map((handle) => {
      const stop: any = { id: `${id}${handle ? " handle" : ""}`, parts, isContentEditable: !handle,
        classList: { contains: (name: string) => handle && name === "resume-drag-handle" },
        closest: () => ({ dataset: { bulletId: id } }), focus: () => { document.activeElement = stop; } };
      stop.nodes = parts.map((data, index) => ({ data, length: data.length, index, owner: stop }));
      return stop;
    }));
  };
  draw(ids.map((id) => [id, [`text of ${id}`]]));
  return { root, draw, document, selection, stop: (id: string) => stops.find((stop) => stop.id === id) };
}

// The caret went to a toolbar button when an edited line was saved, and the next words were lost.
test("the keyboard stays on the line it was moved to when the page is drawn again", () => {
  const { root, draw, document, selection, stop } = page(["a", "b", "c"]);
  stop("b").focus();
  selection.setBaseAndExtent(stop("b").nodes[0], 2, stop("b").nodes[0], 6);
  const back = rememberPlace(root);
  // A line was added above, and the text now stands in two parts.
  draw([["new", ["x"]], ["a", ["text"]], ["b", ["text", " of b"]], ["c", ["text"]]]);
  back();
  assert.equal(document.activeElement.id, "b");
  assert.deepEqual([selection.anchorNode.index, selection.anchorOffset], [0, 2]);
  assert.deepEqual([selection.focusNode.index, selection.focusOffset], [1, 2]);
});

test("a handle stays a handle, and the place of a removed line goes to the one after it", () => {
  const { root, draw, document, stop } = page(["a", "b", "c"]);
  stop("b handle").focus();
  let back = rememberPlace(root);
  draw([["a", ["1"]], ["b", ["2"]], ["c", ["3"]]]);
  back();
  assert.equal(document.activeElement.id, "b handle");
  stop("b").focus();
  back = rememberPlace(root);
  draw([["a", ["1"]], ["c", ["3"]]]);
  back();
  assert.equal(document.activeElement.id, "c");
});

test("drawing the page does not take the keyboard from the chat or a button", () => {
  const { root, draw, document } = page(["a"]);
  document.activeElement = "composer";
  const back = rememberPlace(root);
  draw([["a", ["1"]]]);
  document.activeElement = "composer";
  back();
  assert.equal(document.activeElement, "composer");
});

// Whoever keeps the focus in the window looks for a new place as soon as the page is empty for a moment.
test("the editor puts the keyboard back before anything else can run", () => {
  const editor = readFileSync(new URL("../src/desktop/renderer/src/components/A4ResumeEditor.vue", import.meta.url), "utf8");
  const draw = editor.slice(editor.indexOf("async function draw"), editor.indexOf("function updateScale"));
  const order = ["rememberPlace(root)", "renderResume(root", "decorateEditableFields(root)", "returnToPlace()", "await "].map((text) => draw.indexOf(text));
  assert.ok(order.every((at) => at >= 0), draw);
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
});
