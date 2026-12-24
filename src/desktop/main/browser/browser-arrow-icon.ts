import type { ClickTargetHint } from "./browser-click-target.js";

/** A button with nothing but an arrow on it: no word and no name, only the drawing or the name of the icon. */

/** Runs in the page. Sample points of the one drawing on an element, for the host to judge. */
export const DRAWING_SCRIPT = `
  const drawingOf = (el) => { try {
    const drawings = el.querySelectorAll('svg');
    if (drawings.length !== 1 || drawings[0].querySelector('circle,ellipse,rect,text,image')) return [];
    const points = [];
    for (const shape of Array.from(drawings[0].querySelectorAll('path,line,polyline,polygon')).slice(0, 6)) {
      const style = el.ownerDocument.defaultView.getComputedStyle(shape);
      // Icon sets lay an invisible square under the drawing.
      if (style.fill === 'none' && style.stroke === 'none') continue;
      const length = shape.getTotalLength();
      const at = shape.getCTM() || { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
      for (let step = 0; length > 0 && step <= 60; step += 1) {
        const point = shape.getPointAtLength(length * step / 60);
        points.push([at.a * point.x + at.c * point.y + at.e, at.b * point.x + at.d * point.y + at.f]);
      }
    }
    return points;
  } catch (e) { return []; } };`;

const NAMED = /(?:arrow|chevron|caret|angle)[-_ ]?(?:circle[-_ ]?)?(?:right|forward)(?![a-z])|(?:right|forward|next)[-_ ]?(?:arrow|chevron|caret|angle)|(?<![a-z])(?:navigate[-_ ]next|arrow[-_ ]next|icon[-_ ]next|el-icon-right|anticon-right)(?![a-z])/iu;
/** Icon fonts write the name of the drawing as the text of the button. */
const LIGATURE = /^(?:arrow_forward(?:_ios)?|chevron_right|navigate_next|keyboard_arrow_right|east|arrow_right(?:_alt)?)$/u;

/** A head that points right: the rightmost point halfway up, with a stroke leading to it from above and below. */
function headsRight(points: ReadonlyArray<readonly [number, number]>): boolean {
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const right = Math.max(...xs);
  const width = right - Math.min(...xs);
  const height = Math.max(...ys) - Math.min(...ys);
  if (!(width > 0) || !(height > 0) || height > width * 3 || width > height * 3) return false;
  const middle = Math.min(...ys) + height / 2;
  const tip = points.filter(([x]) => x >= right - width * 0.1);
  const behind = points.filter(([x]) => x >= right - width * 0.35 && x <= right - width * 0.15);
  return tip.every(([, y]) => Math.abs(y - middle) <= height * 0.2) &&
    behind.some(([, y]) => y < middle - height * 0.1) && behind.some(([, y]) => y > middle + height * 0.1);
}

export function drawsArrow(points: ReadonlyArray<readonly [number, number]>): boolean {
  // A shape that points both ways is a diamond or an eye.
  return points.length > 5 && headsRight(points) && !headsRight(points.map(([x, y]) => [-x, y] as const));
}

export function isArrowOnly(hint: ClickTargetHint): boolean {
  const tag = hint.tagName.toLowerCase();
  if (!["button", "a", "input"].includes(tag) && hint.role !== "button") return false;
  const shown = [hint.ariaLabel, hint.text, tag === "input" ? hint.value : "", hint.title, ...(hint.says ?? [])]
    .map((text) => text?.trim() ?? "").filter(Boolean);
  if (shown.length) return shown.every((text) => LIGATURE.test(text));
  return NAMED.test((hint.icon ?? "").replace(/(\p{Ll})(\p{Lu})/gu, "$1-$2")) || drawsArrow(hint.drawing ?? []);
}
