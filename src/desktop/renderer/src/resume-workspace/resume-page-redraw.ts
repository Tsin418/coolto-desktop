/** The slice of the page used here, without DOM lib types so Node tests can import this. */
interface TextNode { readonly length: number }
interface TextRange { selectNodeContents(node: unknown): void; setEnd(node: unknown, offset: number): void; toString(): string }
interface TextSelection {
  readonly anchorNode: unknown;
  readonly anchorOffset: number;
  readonly focusNode: unknown;
  readonly focusOffset: number;
  setBaseAndExtent(anchor: unknown, anchorOffset: number, focus: unknown, focusOffset: number): void;
}
interface MarkedElement {
  readonly ownerDocument: { createElement(tag: "span"): { className: string; append(node: unknown): void } };
  readonly firstChild: unknown;
  append(node: unknown): void;
}
interface Stop {
  readonly isContentEditable: boolean;
  readonly classList: { contains(name: string): boolean };
  closest(selector: string): { readonly dataset: { readonly bulletId?: string } } | null;
  focus(options?: { preventScroll?: boolean }): void;
}
interface PageDocument {
  readonly activeElement: unknown;
  getSelection(): TextSelection | null;
  createRange(): TextRange;
  createTreeWalker(root: unknown, show: number): { nextNode(): unknown };
}
export interface RedrawnPage {
  readonly ownerDocument: PageDocument;
  contains(node: unknown): boolean;
  querySelectorAll(selector: string): Iterable<unknown>;
}

const STOPS = ".resume-editable-text, .resume-locked-field, .resume-drag-handle";
const HANDLE = "resume-drag-handle";
const SHOW_TEXT = 4;

const stopsOf = (page: RedrawnPage): Stop[] => [...page.querySelectorAll(STOPS)] as Stop[];
const bulletOf = (stop: Stop): string | undefined => stop.closest("[data-bullet-id]")?.dataset.bulletId;

/** The selection as distances from the start of the text, which survive new nodes. */
function selectionIn(document: PageDocument, text: Stop): [number, number] | undefined {
  const selection = document.getSelection();
  if (!text.isContentEditable || !selection?.anchorNode || !selection.focusNode) return undefined;
  const distance = (node: unknown, offset: number): number => {
    const range = document.createRange();
    range.selectNodeContents(text);
    range.setEnd(node, offset);
    return range.toString().length;
  };
  return [distance(selection.anchorNode, selection.anchorOffset), distance(selection.focusNode, selection.focusOffset)];
}

function select(document: PageDocument, text: Stop, places: [number, number]): void {
  const nodes: TextNode[] = [];
  const walker = document.createTreeWalker(text, SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) nodes.push(node as TextNode);
  const find = (distance: number): [unknown, number] => {
    let left = distance;
    for (const node of nodes) {
      if (left <= node.length) return [node, left];
      left -= node.length;
    }
    const last = nodes.at(-1);
    return last ? [last, last.length] : [text, 0];
  };
  document.getSelection()?.setBaseAndExtent(...find(places[0]), ...find(places[1]));
}

/**
 * Saving a line draws the page again with new nodes, often when the user is already on the next
 * line. Call this before the page is drawn and the returned function right after it, in the same
 * task: whoever looks after the focus in the window would otherwise move it to another button.
 */
export function rememberPlace(page: RedrawnPage): () => void {
  const document = page.ownerDocument;
  const stops = stopsOf(page);
  const index = stops.indexOf(document.activeElement as Stop);
  const stop = stops[index];
  if (!stop) return () => undefined;
  const bulletId = bulletOf(stop);
  const isHandle = stop.classList.contains(HANDLE);
  const selected = selectionIn(document, stop);
  return () => {
    const now = stopsOf(page);
    const same = bulletId === undefined ? undefined : now.find((next) =>
      bulletOf(next) === bulletId && next.classList.contains(HANDLE) === isHandle);
    const target = same ?? now[Math.min(index, now.length - 1)];
    target?.focus({ preventScroll: true });
    if (target && selected && target.isContentEditable) select(document, target, same ? selected : [0, 0]);
  };
}

/** Marks the text that a waiting change of the assistant replaced. */
export function markChangedText(element: MarkedElement): void {
  const highlight = element.ownerDocument.createElement("span");
  highlight.className = "resume-change-highlight";
  while (element.firstChild) highlight.append(element.firstChild);
  element.append(highlight);
}
