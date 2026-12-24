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

const keptText = new Set<() => string | undefined>();
/**
 * For a page that holds on to typed text after the user has left it: there is no form on screen
 * then, so the page gives the name to ask about itself, or nothing when all is saved.
 */
export function askAboutKeptText(name: () => string | undefined): void { keptText.add(name); }

const nameOf = (form: FormNode): string =>
  (form.getAttribute("aria-label") ?? form.querySelector("h2, h1, h3")?.textContent ?? "").trim();
/** These lie over every page and stay when another one opens. */
const STAYS = ".reply-dialog, .profile-dialog";
/** A form that is part of a page keeps its text or asks itself; dialogs go, and the apply panel closes. */
const goesWithPage = (form: FormNode): boolean =>
  form.matches('[aria-modal="true"]') ? !form.matches(STAYS) : form.closest(".apply-sheet") !== null;

/** A dialog of the page that is shown, typed into or not. */
export const pageDialogOpen = (): boolean => [...document.querySelectorAll('[aria-modal="true"]')]
  .some((dialog) => !dialog.matches(`${STAYS}, ${NOT_WORK}, .apply-sheet, [data-testid="open-forms"]`));

/** Dialogs and page forms somebody has typed into. Saving or cancelling closes one, and it is forgotten. */
export class OpenForms {
  #edited = new Set<FormNode>();
  /** The user chose to quit without the text; typing again takes that back. */
  #givenUp = false;

  public note(field: FormNode): void {
    if (!field.matches(TYPED)) return;
    this.#givenUp = false;
    const form = field.closest('[role="dialog"][aria-modal="true"], form[data-unsaved]');
    if (form && !form.matches(NOT_WORK)) this.#edited.add(form);
  }

  /** The name of every such form that is still open. */
  public titles(): string[] {
    // A dialog that stays open after saving says so itself.
    this.#edited = new Set([...this.#edited].filter((form) =>
      form.isConnected && form.getAttribute("data-unsaved") !== "false"));
    const onScreen = [...this.#edited].map(nameOf);
    const kept = this.#givenUp ? [] : [...keptText].flatMap((name) => name() ?? []);
    return [...new Set([...onScreen, ...kept])];
  }

  /** Those that go away when another page is opened. */
  public onPage(): string[] {
    this.titles();
    return [...this.#edited].filter(goesWithPage).map(nameOf);
  }

  /** The user opens another page without their text. */
  public leavePage(): void {
    this.#edited = new Set([...this.#edited].filter((form) => !goesWithPage(form)));
  }

  public forget(): void {
    this.#edited.clear();
    this.#givenUp = true;
  }
}

/** The forms of the window; also asked about before its data is replaced. */
export const openForms = new OpenForms();
