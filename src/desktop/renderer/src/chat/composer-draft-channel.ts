/** `append` keeps what the user already typed. */
interface ComposerDraftOptions { append?: boolean }
type ComposerDraftListener = (text: string, options: ComposerDraftOptions) => void;

const listeners = new Set<ComposerDraftListener>();

export function publishComposerDraft(text: string, options: ComposerDraftOptions = {}): void {
  listeners.forEach((listener) => listener(text, options));
}

export function subscribeComposerDraft(
  listener: ComposerDraftListener,
): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
