import type { WebContents } from "electron";

const PRESSES = new Set(["mouseDown", "mouseUp", "keyDown", "rawKeyDown", "touchStart", "touchEnd", "gestureTap"]);
const lastPress = new WeakMap<WebContents, number>();

/**
 * Remembers when the user last pressed something in a window of the app. Scripts in it cannot make these
 * events, so a request that comes without one was not a click, whatever the window says.
 */
export function noteUserInput(contents: WebContents | undefined): void {
  if (!contents?.on || lastPress.has(contents)) return;
  lastPress.set(contents, 0);
  contents.on("input-event", (_event, input) => { if (PRESSES.has(input.type)) lastPress.set(contents, Date.now()); });
}

export function userPressed(contents: WebContents | undefined, withinMs: number): boolean {
  return !!contents && Date.now() - (lastPress.get(contents) ?? 0) <= withinMs;
}
