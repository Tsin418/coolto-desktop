/** The part of an element used here, so that Node tests can stand in for the page. */
export interface FormNode {
  readonly isConnected: boolean;
  closest(selector: string): FormNode | null;
  matches(selector: string): boolean;
  getAttribute(name: string): string | null;
  querySelector(selector: string): { textContent: string | null } | null;
}

const TYPED = "textarea, input:not([type]), input[type=text], input[type=email], input[type=tel], " +
  "input[type=url], input[type=number], input[type=date], input[type=datetime-local], input[type=time]";
/** Settings save as you go or hold a one-time passphrase; neither is work that can be lost. */
const NOT_WORK = ".settings-dialog, .privacy-data-dialog";

/** Dialogs and page forms somebody has typed into. Saving or cancelling closes one, and it is forgotten. */
export class OpenForms {
  #edited = new Set<FormNode>();

  public note(field: FormNode): void {
    if (!field.matches(TYPED)) return;
    const form = field.closest('[role="dialog"][aria-modal="true"], form[data-unsaved]');
    if (form && !form.matches(NOT_WORK)) this.#edited.add(form);
  }

  /** The heading of every such dialog that is still open. */
  public titles(): string[] {
    // A dialog that stays open after saving says so itself.
    this.#edited = new Set([...this.#edited].filter((form) =>
      form.isConnected && form.getAttribute("data-unsaved") !== "false"));
    return [...this.#edited].map((form) =>
      (form.querySelector("h2, h1, h3")?.textContent ?? form.getAttribute("aria-label") ?? "").trim());
  }

  public forget(): void {
    this.#edited.clear();
  }
}
