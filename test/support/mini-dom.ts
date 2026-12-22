import vm from "node:vm";

/** Just enough of a page to run the scripts the built-in browser injects. */
export interface MiniNode {
  tag: string;
  attrs?: Record<string, string>;
  style?: Record<string, string>;
  value?: string;
  children?: (MiniNode | string)[];
}

export class MiniElement {
  public readonly tagName: string;
  public readonly childNodes: (MiniElement | string)[] = [];
  public parentElement: MiniElement | null = null;
  public ownerDocument!: MiniDocument;
  public readonly shadowRoot = null;
  public value?: string;
  readonly #attrs: Map<string, string>;
  public constructor(node: MiniNode, private readonly styles: Record<string, string> = node.style ?? {}) {
    this.tagName = node.tag.toUpperCase();
    this.#attrs = new Map(Object.entries(node.attrs ?? {}));
    if (["INPUT", "TEXTAREA"].includes(this.tagName)) this.value = node.value ?? this.getAttribute("value") ?? "";
    for (const child of node.children ?? []) {
      const item = typeof child === "string" ? child : new MiniElement(child);
      if (typeof item !== "string") item.parentElement = this;
      this.childNodes.push(item);
    }
  }
  get id(): string { return this.getAttribute("id") ?? ""; }
  get name(): string { return this.getAttribute("name") ?? ""; }
  get type(): string { return this.tagName === "INPUT" ? this.getAttribute("type") ?? "text" : ""; }
  get readOnly(): boolean { return this.hasAttribute("readonly"); }
  get isContentEditable(): boolean { return this.getAttribute("contenteditable") === "true"; }
  get innerText(): string {
    return this.childNodes.map((child) => typeof child === "string" ? child : child.innerText).join(" ");
  }
  get textContent(): string { return this.innerText; }
  get children(): MiniElement[] {
    return this.childNodes.filter((child): child is MiniElement => typeof child !== "string");
  }
  getAttribute(name: string): string | null { return this.#attrs.get(name) ?? null; }
  setAttribute(name: string, value: string): void { this.#attrs.set(name, String(value)); }
  hasAttribute(name: string): boolean { return this.#attrs.has(name); }
  getBoundingClientRect() { return { width: 100, height: 20 }; }
  getRootNode(): MiniDocument { return this.ownerDocument; }
  closest(selector: string): MiniElement | null {
    for (let at: MiniElement | null = this; at; at = at.parentElement) if (matches(at, selector)) return at;
    return null;
  }
  querySelectorAll(selector: string): MiniElement[] {
    return this.childNodes.flatMap((child) => typeof child === "string" ? [] :
      [...(matches(child, selector) ? [child] : []), ...child.querySelectorAll(selector)]);
  }
  querySelector(selector: string): MiniElement | null { return this.querySelectorAll(selector)[0] ?? null; }
  style(): Record<string, string> {
    // Only the cursor is inherited, as in a browser.
    const cursor = this.styles.cursor ?? this.parentElement?.style().cursor ?? "auto";
    return { position: "static", visibility: "visible", display: "block", ...this.styles, cursor };
  }
}

class MiniDocument {
  public readonly defaultView = {
    HTMLElement: MiniElement, getComputedStyle: (element: MiniElement) => element.style(),
  };
  public readonly activeElement = null;
  public constructor(public readonly body: MiniElement) {
    for (const element of [body, ...body.querySelectorAll("*")]) element.ownerDocument = this;
  }
  querySelectorAll(selector: string): MiniElement[] { return this.body.querySelectorAll(selector); }
  querySelector(selector: string): MiniElement | null { return this.body.querySelector(selector); }
  getElementById(id: string): MiniElement | null {
    return this.querySelectorAll("*").find((element) => element.id === id) ?? null;
  }
}

/** Comma separated `tag`, `tag[attr]`, `[attr="value"]`, `*` and `:not([attr="value"])`. */
function matches(element: MiniElement, selector: string): boolean {
  return selector.split(",").map((part) => part.trim()).some((part) => {
    const excluded = /:not\(\[([\w-]+)="([^"]*)"\]\)/u.exec(part);
    if (excluded && element.getAttribute(excluded[1]!) === excluded[2]) return false;
    const plain = part.replace(/:not\([^)]*\)/u, "");
    const tag = /^[\w-]+/u.exec(plain)?.[0];
    if (tag && tag.toUpperCase() !== element.tagName) return false;
    return [...plain.matchAll(/\[([\w-]+)(?:="([^"]*)")?\]/gu)].every(([, name, value]) =>
      value === undefined ? element.hasAttribute(name!) : element.getAttribute(name!) === value);
  });
}

export function miniPage(...children: MiniNode[]) {
  const document = new MiniDocument(new MiniElement({ tag: "body", children }));
  const run = <T>(script: string): T => {
    const result: unknown = vm.runInNewContext(script, {
      document, window: document.defaultView, CSS: { escape: (value: string) => value },
    });
    return JSON.parse(JSON.stringify(result ?? null)) as T;
  };
  return { document, run };
}
