/** The slice of the page used here, without DOM lib types so Node tests can import this. */
interface Rect { readonly top: number; readonly bottom: number; readonly height: number }
interface TextRange { selectNodeContents(node: unknown): void; getClientRects(): ArrayLike<Rect> }
interface TextSelection {
  readonly isCollapsed: boolean;
  readonly rangeCount: number;
  getRangeAt(index: number): TextRange;
  selectAllChildren(node: unknown): void;
  collapseToEnd(): void;
}
interface Place {
  tabIndex: number;
  readonly contentEditable: string;
  readonly isContentEditable: boolean;
  readonly ownerDocument: { getSelection(): TextSelection | null; createRange(): TextRange };
  focus(): void;
  contains(other: unknown): boolean;
  closest(selector: string): { querySelector(selector: string): unknown } | null;
}
interface Key {
  readonly key: string;
  readonly keyCode: number;
  readonly target: unknown;
  readonly isComposing: boolean;
  readonly defaultPrevented: boolean;
  readonly shiftKey: boolean;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly altKey: boolean;
  preventDefault(): void;
}
export interface ResumePage {
  querySelectorAll(selector: string): Iterable<unknown>;
  addEventListener(type: "focusin", listener: (event: { readonly target: unknown }) => void): void;
  addEventListener(type: "keydown", listener: (event: Key) => void): void;
}

/** What the keyboard can stand on: text to edit, and content that is changed elsewhere. */
const PLACES = ".resume-editable-text, .resume-locked-field";
const HANDLE = ".resume-drag-handle";

const placesOf = (page: ResumePage): Place[] =>
  ([...page.querySelectorAll(PLACES)] as Place[]).filter((place) => place.contentEditable !== "false");

/** The caret stands in the first or the last line of a text, so the arrow would leave it. */
function atEdge(text: Place, down: boolean): boolean {
  const selection = text.ownerDocument.getSelection();
  if (!selection?.isCollapsed || !selection.rangeCount) return false;
  const all = text.ownerDocument.createRange();
  all.selectNodeContents(text);
  const lines = Array.from(all.getClientRects());
  const caret = selection.getRangeAt(0).getClientRects()[0];
  if (!lines.length || !caret) return true;
  return down
    ? caret.bottom > Math.max(...lines.map((line) => line.bottom)) - caret.height / 2
    : caret.top < Math.min(...lines.map((line) => line.top)) + caret.height / 2;
}

function caretToEnd(text: Place): void {
  const selection = text.ownerDocument.getSelection();
  selection?.selectAllChildren(text);
  selection?.collapseToEnd();
}

/**
 * A full page holds some seventy fields and handles. Tab stops once, at the place used last,
 * and at the handle beside it; the up and down arrows go from place to place, in a text only
 * from its first or last line. Call the returned function when the page was drawn again.
 */
export function arrowKeysThroughResume(page: ResumePage): () => void {
  let current = 0;

  function refresh(): void {
    const all = placesOf(page);
    current = Math.min(current, Math.max(0, all.length - 1));
    const handle = all[current]?.closest(".resume-has-drag-handle")?.querySelector(`:scope > ${HANDLE}`);
    all.forEach((place, index) => { place.tabIndex = index === current ? 0 : -1; });
    for (const item of page.querySelectorAll(HANDLE) as Iterable<Place>) {
      item.tabIndex = item === handle ? 0 : -1;
    }
  }

  page.addEventListener("focusin", ({ target }) => {
    const index = placesOf(page).findIndex((place) => place.contains(target));
    if (index < 0 || index === current) return;
    current = index;
    refresh();
  });
  page.addEventListener("keydown", (event) => {
    if (event.defaultPrevented || event.isComposing || event.keyCode === 229) return;
    if (event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const down = event.key === "ArrowDown";
    const target = event.target as Place;
    if (target.isContentEditable && !atEdge(target, down)) return;
    const next = placesOf(page)[current + (down ? 1 : -1)];
    if (!next) return;
    event.preventDefault();
    next.focus();
    if (!down && next.isContentEditable) caretToEnd(next);
  });
  return refresh;
}
