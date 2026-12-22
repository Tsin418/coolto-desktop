interface KeyPress { key: string; repeat: boolean; target: unknown; preventDefault(): void }
interface KeyPage { addEventListener(type: "keydown", listener: (event: KeyPress) => void, capture: true): void }

/**
 * A held Enter key presses its button again and again, and buttons change under it: the second
 * press confirmed what the first one only asked. Every press now needs a key of its own.
 */
export function ignoreHeldEnter(page: KeyPage): void {
  page.addEventListener("keydown", (event) => {
    if (!event.repeat || event.key !== "Enter") return;
    const control = event.target as { closest?(selector: string): unknown } | null;
    if (control?.closest?.("button, a, summary, [role=button]")) event.preventDefault();
  }, true);
}
