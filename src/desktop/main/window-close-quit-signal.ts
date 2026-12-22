// A window can cancel a running quit (unsaved draft prompt, a page that blocks its
// unload). Work that waits for the app to exit, like an update install, listens here.
const listeners = new Set<() => void>();

/** Calls `listener` once if the current quit is cancelled; returns an unsubscribe. */
export function onceQuitCancelled(listener: () => void): () => void {
  const entry = (): void => listener();
  listeners.add(entry);
  return () => { listeners.delete(entry); };
}

export function signalQuitCancelled(): void {
  const current = [...listeners];
  listeners.clear();
  for (const listener of current) listener();
}
