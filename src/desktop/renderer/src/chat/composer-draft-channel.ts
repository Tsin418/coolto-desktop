/** `append` keeps what the user already typed. */
interface ComposerDraftOptions { append?: boolean }
type ComposerDraftListener = (text: string, options: ComposerDraftOptions) => void;

const listeners = new Set<ComposerDraftListener>();
let unsent = "";

/** The message box is gone while another page covers the chat; what was typed and not sent waits here. */
export function keepUnsentText(text: string): void { unsent = text; }
export function takeUnsentText(): string {
  const text = unsent;
  unsent = "";
  return text;
}

export function publishComposerDraft(text: string, options: ComposerDraftOptions = {}): void {
  listeners.forEach((listener) => listener(text, options));
}

export function subscribeComposerDraft(
  listener: ComposerDraftListener,
): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
