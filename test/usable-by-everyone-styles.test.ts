import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";

const root = "src/desktop/renderer/src/";
const read = (name: string) => readFileSync(root + name, "utf8").replaceAll("\r\n", "\n");
const files = readdirSync(root, { recursive: true, encoding: "utf8" }).map((name) => name.replaceAll("\\", "/"));
const styles = files.filter((name) => /\.(?:css|vue)$/u.test(name)).map((name) => {
  const text = read(name);
  const css = name.endsWith(".vue") ? [...text.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gu)].map((part) => part[1]).join("\n") : text;
  return { name, css: css.replaceAll(/\/\*[\s\S]*?\*\//gu, "") };
});
const templates = files.filter((name) => name.endsWith(".vue")).map((name) => ({ name, text: read(name) }));

// Panes were added one by one, and each new one started with the grey system scrollbar.
test("everything that scrolls has the App scrollbar, and none is invisible but the browser tabs", () => {
  const css = read("styles/app-scrollbar.css").replaceAll(/\/\*[\s\S]*?\*\//gu, "").trim();
  assert.match(css, /^\*,[^{]*\{\s*scrollbar-color: transparent transparent;\s*scrollbar-width: thin;/u);
  assert.match(css, /\n\*:hover,[^{]*\{\s*scrollbar-color: color-mix\(/u);
  assert.deepEqual(styles.filter(({ css: text }) => /scrollbar-width: none/u.test(text)).map(({ name }) => name),
    ["browser-shell/BrowserTabStrip.vue"]);
});

// In a column with one card the open menu scrolled that card away.
test("the list of a board column fills the column, so the status menu fits under a single card", () => {
  const css = read("styles/tracker-board.css");
  assert.match(css, /\n\.tracker-column-list \{\s*min-height: 0;\s*flex: 1;/u);
  assert.match(css, /grid-template-rows: minmax\(410px, 1fr\);/u);
});

// At 34 to 55 % the label of a disabled button could not be read at all.
test("a disabled control is faded, not unreadable", () => {
  const faint = styles.flatMap(({ name, css }) => [...css.matchAll(/([^{}]*:disabled[^{}]*)\{([^}]*)\}/gu)]
    .filter(([, selector]) => !selector!.includes(":not(:disabled)"))
    .filter(([, , body]) => Number(/(?:^|[;\s])opacity: *(\d*\.?\d+)/u.exec(body!)?.[1] ?? 1) < 0.7)
    .map(([, selector]) => `${name} ${selector!.trim()}`));
  assert.deepEqual(faint, []);
});

test("a waiting main button reads at 4.5:1 in both themes", () => {
  const rule = /\.primary-button:disabled[^{]*\{([^}]*)\}/u.exec(read("styles/accessibility.css"))![1]!;
  const [background, color] = [/background: var\(--([\w-]+)\)/u, /[^-]color: var\(--([\w-]+)\)/u].map((part) => part.exec(rule)![1]!);
  assert.match(rule, /opacity: 1;/u);
  const themes = [...read("styles/tokens.css").matchAll(/:root(?:\.dark)?\s*\{([^}]+)\}/gu)].map((match) => match[1]!);
  assert.equal(themes.length, 2);
  for (const theme of themes) {
    const [first, second] = [background!, color!].map((token) => luminance(theme, token)).sort((left, right) => right - left);
    assert.ok((first! + 0.05) / (second! + 0.05) >= 4.5);
  }
});

test("the place of the keyboard has a ring in the text colour, not the faint one of the browser", () => {
  const css = read("styles/accessibility.css");
  assert.match(css, /\n:where\(:focus-visible\) \{\s*outline: 2px solid var\(--text\);/u);
});

test("motion stops when the system asks for less of it, and high contrast keeps frames and focus", () => {
  const css = read("styles/accessibility.css");
  assert.match(read("styles/base.css"), /@import "\.\/accessibility\.css";/u);
  assert.match(css, /prefers-reduced-motion: reduce\) \{\s*\*,[\s\S]*?animation-iteration-count: 1 !important/u);
  const contrast = css.slice(css.indexOf("forced-colors: active"));
  assert.match(contrast, /\.dialog-card,[\s\S]*?border: 1px solid ButtonBorder/u);
  assert.match(contrast, /:focus-visible \{\s*outline: 2px solid Highlight/u);
});

test("an error under a field belongs to the field", () => {
  for (const { name, text } of templates) {
    for (const [tag] of text.matchAll(/<small[^>]*class="(?:experience|profile)-field-error"[^>]*>/gu)) {
      if (tag.includes('role="alert"')) continue;
      const id = /:?id="(.+?)"/u.exec(tag)?.[1]?.replaceAll(/[`']/gu, "");
      assert.ok(id, `${name}: ${tag} has no id`);
      const described = [...text.matchAll(/:(?:aria-)?described-?by="(.+?)"/gu)].map((match) => match[1]!);
      assert.ok(described.some((value) => value.includes(id)), `${name}: no field points to ${id}`);
    }
  }
});

test("the place the user is at is said, not only coloured", () => {
  const wanted = { "components/SidebarPrimaryNavigation.vue": "page", "components/Sidebar.vue": "true",
    "components/ApplicationCalendarView.vue": "date" };
  for (const [name, value] of Object.entries(wanted)) {
    assert.match(read(name), new RegExp(`:aria-current="[^"]*'${value}'`, "u"), name);
  }
});

// v-model waits for the end of a composition; :value with @input filtered by "ni" on the way to 你.
test("a search field does not filter by half-typed pinyin", () => {
  const eager = templates.filter(({ text }) => /<input[^>]*:value="query"[^>]*@input=/u.test(text));
  assert.deepEqual(eager.map(({ name }) => name), []);
});

test("Escape that cancels a composition does not close the dialog around the field", () => {
  for (const name of ["components/DataExportDialog.vue", "components/DataRestoreDialog.vue", "mail/MailClientForm.vue"]) {
    assert.match(read(name), /isImeComposing\(\$?event\)/u, name);
  }
});

function luminance(theme: string, token: string): number {
  const hex = new RegExp(`--${token}:\\s*#([0-9a-f]{6})`, "iu").exec(theme)![1]!;
  const [red, green, blue] = [0, 2, 4].map((at) => Number.parseInt(hex.slice(at, at + 2), 16) / 255)
    .map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  return 0.2126 * red! + 0.7152 * green! + 0.0722 * blue!;
}
