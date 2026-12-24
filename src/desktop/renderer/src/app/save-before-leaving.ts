/** Sends what is still unsaved when the page goes away. An app that quits waits for the answer. */
export function saveBeforeLeaving(save: () => Promise<unknown>): () => void {
  const leaving = (event: Event): void => {
    const saving = save();
    // See `pageBlocksUnload`, which puts the list there.
    (event as Event & { saving?: Promise<unknown>[] } | undefined)?.saving?.push(saving);
  };
  window.addEventListener("beforeunload", leaving);
  return () => window.removeEventListener("beforeunload", leaving);
}
