import type { BrowserPageHandoffNavigationRequest } from
  "../../../../browser/browser-agent-task-navigation.js";

type Listener = (request: BrowserPageHandoffNavigationRequest) => void;
const listeners = new Set<Listener>();
/**
 * A handoff published while no composer was mounted. It is handed to the next
 * subscriber exactly once; replaying it on every mount re-sent old pages.
 */
let pending: BrowserPageHandoffNavigationRequest | undefined;

export function publishBrowserPageHandoff(
  request: BrowserPageHandoffNavigationRequest,
): void {
  pending = listeners.size === 0 ? request : undefined;
  for (const listener of listeners) listener(request);
}

export function subscribeBrowserPageHandoff(listener: Listener): () => void {
  listeners.add(listener);
  const request = pending;
  pending = undefined;
  if (request) listener(request);
  return () => listeners.delete(listener);
}
