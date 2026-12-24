/**
 * For buttons that the next job of a queue puts under the pointer again: the second click of a
 * double click must not record or skip that job. A key press counts no clicks.
 */
export function firstClick(event: { detail: number }, action: () => unknown): void {
  if (event.detail < 2) void action();
}
