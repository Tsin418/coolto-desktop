import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import test from "node:test";

const RENDERER = join(process.cwd(), "src/desktop/renderer/src");
const tokens = readFileSync(join(RENDERER, "styles/tokens.css"), "utf8");
const themes = [...tokens.matchAll(/(:root(?:\.dark)?)\s*\{([^}]+)\}/gu)]
  .map(([, name, body]) => ({ name: name!, body: body! }));

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}
const sources = files(RENDERER).filter((path) => /\.(?:css|vue|ts)$/u.test(path))
  .map((path) => ({ at: relative(RENDERER, path).replaceAll("\\", "/"), text: readFileSync(path, "utf8") }))
  // Windows lists names without regard to case, macOS and Linux do not.
  .sort((left, right) => left.at < right.at ? -1 : 1);

function hex(body: string, token: string): string {
  const value = new RegExp(`--${token}:\\s*(#[0-9a-f]{6})\\b`, "iu").exec(body)?.[1];
  assert.ok(value, `missing --${token}`);
  return value;
}

function luminance(color: string): number {
  const [r, g, b] = [1, 3, 5].map((at) => Number.parseInt(color.slice(at, at + 2), 16) / 255)
    .map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrast(left: string, right: string): number {
  const [high, low] = [luminance(left), luminance(right)].sort((a, b) => b - a);
  return (high! + 0.05) / (low! + 0.05);
}

/** A token of a theme; the dark theme keeps what it does not set, and a token may name another. */
function color(theme: string, token: string): string {
  const bodies = themes.filter(({ name }) => name === ":root" || name === theme).reverse();
  const value = bodies.map(({ body }) => new RegExp(`--${token}:\\s*([^;]+);`, "u").exec(body)?.[1]?.trim())
    .find((found) => found !== undefined);
  assert.ok(value, `missing --${token}`);
  const alias = /^var\(--([\w-]+)\)$/u.exec(value)?.[1];
  return alias ? color(theme, alias) : value;
}

function mix(top: string, ground: string, share: number): string {
  return `#${[1, 3, 5].map((at) => Math.round(Number.parseInt(top.slice(at, at + 2), 16) * share
    + Number.parseInt(ground.slice(at, at + 2), 16) * (1 - share)).toString(16).padStart(2, "0")).join("")}`;
}

test("every text colour can be read on every surface, in both themes", () => {
  assert.equal(themes.length, 2);
  const texts = ["text", "text-soft", "muted", "muted-light", "danger", "success", "warning", "info"];
  const surfaces = ["bg", "surface", "surface-hover", "surface-strong", "surface-float", "code-bg"];
  const weak = themes.flatMap(({ name, body }) => texts.flatMap((text) => surfaces.flatMap((surface) => {
    const ratio = contrast(hex(body, text), hex(body, surface));
    return ratio >= 4.5 ? [] : [`${name} --${text} on --${surface}: ${ratio.toFixed(2)}`];
  })));
  assert.deepEqual(weak, []);
});

test("text on a tint of its own colour can be read, in both themes", () => {
  const rules = sources.filter(({ at }) => at.endsWith(".css")).flatMap(({ at, text }) =>
    [...text.matchAll(/([^{}]+)\{([^{}]+)\}/gu)].map(([, selector, body]) => ({ at, selector: selector!.trim(), body: body! })));
  const weak = rules.flatMap(({ at, selector, body }) => {
    const tint = /background(?:-color)?:\s*color-mix\(in srgb,\s*var\(--([\w-]+)\)\s*(\d+)%,\s*var\(--([\w-]+)\)\)/u.exec(body);
    const text = /(?<![\w-])color:\s*var\(--([\w-]+)\)/u.exec(body)?.[1];
    if (!tint || !text) return [];
    const stages = ["applied", "screening", "interviewing", "result"].map((stage) => `stage-${stage}`);
    return themes.flatMap((theme) => (tint[1] === "stage-color" ? stages : [tint[1]!]).flatMap((name) => {
      const ground = mix(color(theme.name, name), color(theme.name, tint[3]!), Number(tint[2]) / 100);
      const ratio = contrast(color(theme.name, text === "stage-color" ? name : text), ground);
      return ratio >= 4.5 ? [] : [`${theme.name} ${at} ${selector.split("\n").at(-1)} ${name}: ${ratio.toFixed(2)}`];
    }));
  });
  assert.deepEqual(weak, []);
});

test("a style only uses variables that exist", () => {
  // A colour from a missing variable is no colour: the badge for a ready update was invisible.
  const defined = new Set(sources.flatMap(({ text }) =>
    [...text.matchAll(/(--[\w-]+)["'\]]*\s*:/gu)].map((match) => match[1]!)));
  const missing = sources.flatMap(({ at, text }) =>
    [...text.matchAll(/var\((--[\w-]+)/gu)].map((match) => match[1]!)
      .filter((name) => !defined.has(name)).map((name) => `${at} ${name}`));
  assert.deepEqual([...new Set(missing)], []);
});

test("text follows the theme instead of a fixed colour", () => {
  // The resume page is paper: it stays white in both themes, and so do the marks on it.
  const paper = /^(?:styles\/(?:tokens|fonts|base-artifact-resume|base-resume-editor)\.css|resume-renderer\/|resume\/|lib\/|browser-)/u;
  const fixed = sources.filter(({ at }) => !paper.test(at) && /\.(?:css|vue)$/u.test(at))
    .flatMap(({ at, text }) => [...text.matchAll(/(?<![\w-])color:\s*(#[0-9a-f]{3,8})\b/giu)]
      // White on the red of a danger or close button.
      .filter((match) => match[1]!.toLowerCase() !== "#fff")
      .map((match) => `${at} ${match[1]}`));
  assert.deepEqual(fixed, []);
});

test("a field without the browser's outline shows the focus in another way", () => {
  // Containers that take the focus only by script, and a text that cannot be edited.
  const NOT_A_CONTROL = /^(?:h2:focus|\.privacy-full-text|\.resume-locked-field|\.tracker-card)$/u;
  const FRAME: Record<string, string> = { ".address": ".omnibox", ".find-input": ".find-bar" };
  const css = sources.filter(({ at }) => /\.(?:css|vue)$/u.test(at))
    // The first rule of a file must not start with what stands before it.
    .map(({ text }) => text.replace(/\/\*[\s\S]*?\*\//gu, "").replace(/<\/?style[^>]*>/gu, "}")).join("}");
  const rules = [...css.matchAll(/([^{};]+)\{([^{}]*)\}/gu)].map(([, names, body]) =>
    ({ names: names!.split(",").map((name) => name.trim().replace(/\s+/gu, " ")), body: body! }));
  const focus = rules.flatMap(({ names, body }) =>
    /box-shadow|border-color|outline:|background/u.test(body) ? names.filter((name) => /:focus/u.test(name)) : [])
    .map((name) => name.replace(/:focus(?:-visible|-within)?/gu, ""));
  const hidden = rules.filter(({ body }) => /outline:\s*(?:0|none)/u.test(body)).flatMap(({ names }) => names)
    .filter((name) => !NOT_A_CONTROL.test(name) && !/:(?:hover|focus)/u.test(name))
    .map((name) => FRAME[name] ?? name);
  const silent = hidden.filter((name) =>
    !focus.some((shown) => name === shown || name.startsWith(`${shown} `)));
  assert.deepEqual(silent, []);
});

test("a focus ring can be seen, in both themes", () => {
  // Selects and buttons have no cursor to show where the keyboard is. The composer has one.
  const rules = sources.filter(({ at }) => /\.(?:css|vue)$/u.test(at)).flatMap(({ at, text }) =>
    [...text.replace(/\/\*[\s\S]*?\*\//gu, "").matchAll(/([^{};]+)\{([^{}]*)\}/gu)]
      .map(([, names, body]) => ({ at, names: names!.trim().replace(/\s+/gu, " "), body: body! })))
    .filter(({ names }) => /:focus/u.test(names) && names !== ".composer:focus-within");
  const weak = rules.flatMap(({ at, names, body }) => {
    const ring = [...body.matchAll(/(?:outline|border-color|box-shadow):([^;]+)/gu)].map((match) => match[1]!).join(" ");
    const mixed = [...ring.matchAll(/color-mix\(in srgb,\s*var\(--([\w-]+)\)\s*(\d+)%,\s*transparent\)/gu)];
    const plain = [...ring.replace(/color-mix\([^)]*\)[^)]*\)/gu, "").matchAll(/var\(--([\w-]+)\)/gu)]
      .map((match) => match[1]!).filter((name) => !name.startsWith("shadow-"));
    if (!mixed.length && !plain.length) return [];
    return themes.flatMap((theme) => {
      const ground = color(theme.name, "bg");
      const best = Math.max(...plain.map((name) => contrast(color(theme.name, name), ground)),
        ...mixed.map(([, name, share]) =>
          contrast(mix(color(theme.name, name!), ground, Number(share) / 100), ground)));
      return best >= 3 ? [] : [`${theme.name} ${at} ${names}: ${best.toFixed(2)}`];
    });
  });
  assert.deepEqual(weak, []);
});
