/**
 * Reloads after the data behind the page was cleared or restored. A form with unsaved changes
 * would otherwise refuse, and leave a page on screen that shows what is no longer there.
 */
export function reloadPage(): void {
  window.addEventListener("beforeunload", (event) => event.stopImmediatePropagation(), { capture: true });
  window.location.reload();
}
