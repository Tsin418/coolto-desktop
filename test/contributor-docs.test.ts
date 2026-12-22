import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";

// Somebody who has just cloned the repository follows these files word by word. Every link, path
// and command in them has to exist, and no script may ask for the hosted service that is gone.
const TEMPLATES = [
  ".github/PULL_REQUEST_TEMPLATE.md",
  ...readdirSync(".github/ISSUE_TEMPLATE").filter((name) => name.endsWith(".md"))
    .map((name) => `.github/ISSUE_TEMPLATE/${name}`),
];
const DOCS = [
  "README.md", "README.en.md", "CONTRIBUTING.md", "SECURITY.md", "CODE_OF_CONDUCT.md", "PRODUCT.md",
  "THIRD_PARTY_NOTICES.md", "AGENTS.md", ...TEMPLATES,
  "local-docs/local-diagnostics.md", "local-docs/site-support-boundary.md",
  "local-docs/desktop-release-hardening-runbook.md",
  "local-docs/oss-self-test-checklist.md", "local-docs/oss-gui-self-test.md",
  "resources/resume-template/README.md",
];
const REPOSITORY = "https://github.com/JsChen766/coolto-desktop/blob/main/";
/** Built, installed or written by the user; not in a fresh clone. */
const NOT_IN_A_CLONE = /^(?:out|dist-electron|local-builds|local-qa-data|local-output|node_modules)\/|\/artifacts\/|\/index\.bin$/u;
const { scripts } = JSON.parse(readFileSync("package.json", "utf8")) as { scripts: Record<string, string> };
const read = (path: string): string => readFileSync(path, "utf8").replaceAll("\r\n", "\n");

/** The anchor GitHub gives a heading. */
function anchors(path: string): Set<string> {
  return new Set([...read(path).matchAll(/^#+ (.+)$/gmu)].map(([, title]) => title!.trim().toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, "").replace(/\s/gu, "-")));
}

test("links in the documents of a contributor lead somewhere", () => {
  const broken: string[] = [];
  for (const doc of DOCS) {
    for (const [, link] of read(doc).matchAll(/\]\(([^)\s]+)\)/gu)) {
      const local = link!.startsWith(REPOSITORY) ? resolve(link!.slice(REPOSITORY.length)) : link!;
      if (/^https?:/u.test(local)) continue;
      const [path, anchor] = local.split("#");
      const target = path ? resolve(dirname(doc), path) : resolve(doc);
      if (!existsSync(target)) broken.push(`${doc}: ${link}`);
      else if (anchor && !anchors(target).has(decodeURIComponent(anchor))) broken.push(`${doc}: ${link} (no such heading)`);
    }
  }
  assert.deepEqual(broken, []);
});

test("commands and repository paths named in those documents exist", () => {
  const missing: string[] = [];
  for (const doc of DOCS) {
    const text = read(doc);
    for (const [, name] of text.matchAll(/npm run (?:-s )?([a-z][a-z0-9:-]*)/gu)) {
      if (!scripts[name!]) missing.push(`${doc}: npm run ${name}`);
    }
    for (const [, path] of text.matchAll(/(?:`|node )((?:src|test|scripts|native|build|local-docs|third_party|resources)\/[\w./-]+)(?![\w./*-])/gu)) {
      if (!NOT_IN_A_CLONE.test(path!) && !existsSync(path!)) missing.push(`${doc}: ${path}`);
    }
  }
  assert.deepEqual(missing, []);
});

test("every npm script starts files and scripts that exist", () => {
  const missing: string[] = [];
  for (const [name, command] of Object.entries(scripts)) {
    for (const [path] of command.matchAll(/(?:scripts|src)\/[\w./-]+/gu)) {
      if (!existsSync(path)) missing.push(`${name}: ${path}`);
    }
    for (const [, other] of command.matchAll(/npm run ([a-z][a-z0-9:-]*)/gu)) {
      if (!scripts[other!]) missing.push(`${name}: npm run ${other}`);
    }
  }
  assert.deepEqual(missing, []);
});

test("no script needs the old hosted service, its account or files outside the repository", () => {
  const gone = /CooltoApiClient|performEmailOtpLogin|ensureAuthenticated|COOLTO_(?:EMAIL|PASSWORD|DEV_LOGIN|OTP_EMAIL)|cv-agent-app", "\.env|\.cursor-pm|[A-Z]:\/Users\//u;
  const files = readdirSync("scripts", { recursive: true, encoding: "utf8" })
    .map((name) => join("scripts", name)).filter((path) => /\.(?:mjs|cjs|ts)$/u.test(path));
  assert.ok(files.length > 30);
  assert.deepEqual(files.filter((path) => gone.test(read(path))).map((path) => path.replaceAll("\\", "/")), []);
});

// On a computer that blocks ::1, "localhost" gave an empty window. The tools have to find the page there.
test("the development page is served on 127.0.0.1 and the desktop driver recognises it", async () => {
  assert.match(read("electron.vite.config.ts"), /renderer: \{[^}]*server: \{ host: "127\.0\.0\.1" \}/u);
  const driver = await import(pathToFileURL(resolve("scripts/support/coolto-desktop-cdp.mjs")).href) as {
    isCooltoPageUrl(url: string): boolean;
  };
  assert.equal(driver.isCooltoPageUrl("http://127.0.0.1:5173/"), true);
  assert.equal(driver.isCooltoPageUrl("http://localhost:5173/"), true);
  assert.equal(driver.isCooltoPageUrl("https://example.com/"), false);
});

test("the Chinese and the English README give the same commands, links and tables", () => {
  const shape = (path: string) => {
    const text = read(path);
    return {
      headings: [...text.matchAll(/^(#+) /gmu)].map(([, level]) => level),
      commands: [...text.matchAll(/(?:npm (?:run|install|start)|git clone|node -v)[^`\n"]*/gu)].map(([line]) => line.trim()),
      tableRows: [...text.matchAll(/^\| /gmu)].length,
      links: [...text.matchAll(/\]\(([^)\s#]+)/gu)].map(([, link]) => link!).filter((link) => !/README/u.test(link))
        .map((link) => link.replace(/-(?:zh|en)\.png$/u, ".png")).sort(),
      names: [...new Set([...text.matchAll(/`([\w%~./: -]+)`/gu)].map(([, name]) => name!))].sort(),
    };
  };
  assert.deepEqual(shape("README.en.md"), shape("README.md"));
});

// A picture that is missing or has no description tells a reader, or a screen reader, nothing.
test("both READMEs show the same pictures, each with a description in the language of the file", () => {
  const MAX_BYTES = 320_000;
  const problems: string[] = [];
  const shown = (readme: string, language: "zh" | "en") => {
    const text = read(readme);
    if (/<img\b/iu.test(text)) problems.push(`${readme}: write pictures as ![description](path)`);
    return [...text.matchAll(/!\[([^\]]*)\]\(([^)\s]*)[^)]*\)/gu)].map(([, alt, path]) => {
      const name = /^docs\/images\/([a-z0-9-]+)-(zh|en)\.png$/u.exec(path!);
      if (!name || name[2] !== language) problems.push(`${readme}: ${path} is not docs/images/<name>-${language}.png`);
      if (!existsSync(path!)) problems.push(`${readme}: ${path} is missing`);
      else if (statSync(path!).size > MAX_BYTES) problems.push(`${readme}: ${path} is larger than ${MAX_BYTES} bytes`);
      if (alt!.trim().length < 12) problems.push(`${readme}: ${path} has no useful description`);
      else if (/\p{Script=Han}/u.test(alt!) !== (language === "zh")) problems.push(`${readme}: ${path} is described in the other language`);
      return name?.[1] ?? path!;
    });
  };
  const chinese = shown("README.md", "zh");
  assert.deepEqual(shown("README.en.md", "en"), chinese);
  assert.deepEqual(problems, []);
  assert.ok(chinese.length >= 5, "the READMEs show what the app looks like");
  const used = chinese.flatMap((name) => [`${name}-en.png`, `${name}-zh.png`]).sort();
  assert.deepEqual(readdirSync("docs/images").sort(), used, "a picture no README shows");
});
