/**
 * Where a field's accept/reject buttons go. The user approves what the page shows, so the
 * buttons take the first spot that hides neither a value nor other buttons, and the
 * least-covering one when a crowded page has no free spot. Executed in the page.
 */
export const OVERLAY_PLACEMENT_RUNTIME_SCRIPT = `
  const VALUE_CONTROLS = 'input:not([type="hidden"]),select,textarea,[contenteditable=""],[contenteditable="true"]';
  const overlapArea = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left))
    * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
  /** The review bar (it would cover the buttons), every reviewed value and every other form control. */
  const occupiedRects = () => {
    const elements = [toolbar, ...document.querySelectorAll(VALUE_CONTROLS)];
    for (const entry of entries) {
      if (!entry.element) continue;
      elements.push(entry.element);
      // What a tick approves is written in its label.
      if (isCheckable(entry.record)) elements.push(...(entry.element.labels || []));
    }
    return elements.map((element) => element.getBoundingClientRect())
      .filter((rect) => rect.width > 0 && rect.height > 0);
  };
  const placeBadge = (rect, width, height, viewport, occupied, placed) => {
    const gap = 6;
    const middle = rect.top + (rect.height - height) / 2;
    const candidates = [
      { top: middle, left: rect.right + gap },
      { top: middle, left: rect.left - width - gap },
      { top: rect.top - height - gap, left: rect.right - width },
      { top: rect.top - height - gap, left: rect.left },
      { top: rect.bottom + gap, left: rect.right - width },
      { top: rect.bottom + gap, left: rect.left },
    ];
    const inside = (point) => point.left >= 0 && point.left + width <= viewport.width
      && point.top >= 0 && point.top + height <= viewport.height;
    const usable = candidates.filter(inside);
    let best = null;
    for (const point of usable.length ? usable : candidates) {
      const left = Math.max(0, Math.min(point.left, viewport.width - width));
      const top = Math.max(0, point.top);
      const box = { left, top, right: left + width, bottom: top + height };
      let covered = 0;
      for (const other of occupied) covered += overlapArea(box, other);
      // Rows closer together than the buttons are tall may touch by a few pixels.
      for (const other of placed) {
        covered += overlapArea(box, { ...other, top: other.top + 6, bottom: other.bottom - 6 });
      }
      if (!best || covered < best.covered) best = { box, covered };
      if (covered === 0) break;
    }
    return best.box;
  };
`;
