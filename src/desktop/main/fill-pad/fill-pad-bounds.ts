export interface PadBounds { x: number; y: number; width: number; height: number }

export const PAD_SIZE = { width: 340, height: 600, minWidth: 300, minHeight: 420 };

/** How much of the title bar must be on a screen for the window to be taken hold of. */
const GRIP = { width: 120, height: 32 };

/**
 * Where the window opens: where it was, moved back into view when that screen is gone or smaller
 * now; the first time at the right edge of `areas[0]`, beside the browser.
 */
export function padBounds(saved: Partial<PadBounds> | undefined, areas: readonly PadBounds[]): PadBounds {
  const home = areas[0]!;
  const fit = (area: PadBounds, width: number, height: number) => ({
    width: Math.max(Math.min(width, area.width), Math.min(PAD_SIZE.minWidth, area.width)),
    height: Math.max(Math.min(height, area.height), Math.min(PAD_SIZE.minHeight, area.height)),
  });
  const { x, y, width = PAD_SIZE.width, height = PAD_SIZE.height } = saved ?? {};
  const area = x === undefined || y === undefined ? undefined : areas.find((item) =>
    Math.min(x + width, item.x + item.width) - Math.max(x, item.x) >= GRIP.width &&
    y >= item.y - GRIP.height / 2 && y <= item.y + item.height - GRIP.height);
  if (!area) {
    const size = fit(home, width, height);
    return { x: home.x + home.width - size.width - 16, y: home.y + Math.round((home.height - size.height) / 2), ...size };
  }
  const size = fit(area, width, height);
  return {
    x: Math.min(Math.max(x!, area.x), area.x + area.width - size.width),
    y: Math.min(Math.max(y!, area.y), area.y + area.height - size.height),
    ...size,
  };
}
