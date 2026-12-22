import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { createRequire } from "node:module";

import ts from "typescript";

// The compiler ships its template node types separately; only a few fields are read here.
const { parse } = createRequire(import.meta.url)("@vue/compiler-sfc") as {
  parse(source: string): { descriptor: {
    scriptSetup: { content: string; loc: { start: { line: number } } } | null;
    template: { ast?: TemplateNode } | null;
  } };
};

interface TemplateNode {
  type: number;
  /** 1 for a component: a label it is given is translated inside. */
  tagType?: number;
  content?: string | { content: string };
  value?: { content: string };
  exp?: { content: string };
  loc: { start: { line: number } };
  props?: TemplateNode[];
  children?: Array<TemplateNode | string>;
}

export interface RendererText {
  text: string;
  /** `file:line`, relative to the renderer source folder. */
  at: string;
  /** Written straight into an HTML element, where no translation call can reach it. */
  raw: boolean;
  /** Name of the property, constant or called function the literal belongs to. */
  owner: string;
}

export const RENDERER_ROOT = join(process.cwd(), "src/desktop/renderer/src");
const CJK = /[一-鿿]/u;
const TEXT_NODE = 2;
const INTERPOLATION = 5;
const ATTRIBUTE = 6;
const DIRECTIVE = 7;

/** Every Chinese literal of the renderer's own sources, comments and catalogs excluded. */
export function rendererTexts(skip: RegExp): RendererText[] {
  return sources(RENDERER_ROOT).flatMap((path) => {
    const at = relative(RENDERER_ROOT, path).replaceAll("\\", "/");
    if (at.startsWith("i18n/") || skip.test(at)) return [];
    const source = readFileSync(path, "utf8");
    if (path.endsWith(".ts")) return literals(source, at, 1);
    const { descriptor } = parse(source);
    const script = descriptor.scriptSetup;
    return [
      ...script ? literals(script.content, at, script.loc.start.line) : [],
      ...descriptor.template?.ast ? markup(descriptor.template.ast, at) : [],
    ];
  });
}

/** The same for one file of the main process, which builds the text of approval cards. */
export function hostTexts(path: string): RendererText[] {
  return literals(readFileSync(join(process.cwd(), path), "utf8"), path, 1);
}

function sources(directory: string): string[] {
  return readdirSync(directory).flatMap((name) => {
    const path = join(directory, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.(vue|ts)$/u.test(name) ? [path] : [];
  });
}

function markup(node: TemplateNode, at: string): RendererText[] {
  const line = node.loc.start.line;
  const own: RendererText[] = [];
  if (node.type === TEXT_NODE && typeof node.content === "string" && CJK.test(node.content)) {
    own.push({ text: node.content.trim(), at: `${at}:${line}`, raw: true, owner: "" });
  }
  if (node.type === INTERPOLATION && typeof node.content === "object") {
    own.push(...literals(`(${node.content.content})`, at, line));
  }
  for (const prop of node.props ?? []) {
    if (prop.type === ATTRIBUTE && prop.value && CJK.test(prop.value.content)) {
      own.push({ text: prop.value.content, at: `${at}:${prop.loc.start.line}`, raw: node.tagType !== 1, owner: "" });
    }
    if (prop.type === DIRECTIVE && prop.exp) own.push(...literals(`(${prop.exp.content})`, at, prop.loc.start.line));
  }
  return [...own, ...(node.children ?? []).flatMap((child) =>
    typeof child === "object" ? markup(child, at) : [])];
}

function literals(source: string, at: string, firstLine: number): RendererText[] {
  const file = ts.createSourceFile("source.ts", source, ts.ScriptTarget.Latest, true);
  const found: RendererText[] = [];
  const visit = (node: ts.Node): void => {
    const joined = concatenated(node);
    if (joined !== undefined) {
      const line = firstLine + file.getLineAndCharacterOfPosition(node.getStart()).line;
      if (CJK.test(joined)) found.push({ text: joined, at: `${at}:${line}`, raw: false, owner: owner(node) });
      return;
    }
    const text = ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) ? node.text
      : ts.isTemplateExpression(node) ? [node.head, ...node.templateSpans.map((span) => span.literal)]
        .map((part) => part.text).join("{}") : "";
    if (CJK.test(text)) {
      const line = firstLine + file.getLineAndCharacterOfPosition(node.getStart()).line;
      found.push({ text, at: `${at}:${line}`, raw: false, owner: owner(node) });
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}

/** A long sentence written as `"…" + "…"` is one label. */
function concatenated(node: ts.Node): string | undefined {
  if (!ts.isBinaryExpression(node) || node.operatorToken.kind !== ts.SyntaxKind.PlusToken) return undefined;
  const [left, right] = [node.left, node.right].map((side) =>
    ts.isStringLiteral(side) ? side.text : concatenated(side));
  return left === undefined || right === undefined ? undefined : left + right;
}

function owner(node: ts.Node): string {
  const parent = node.parent;
  if (ts.isBinaryExpression(parent) || ts.isConditionalExpression(parent) ||
      ts.isParenthesizedExpression(parent) || ts.isArrayLiteralExpression(parent)) {
    return owner(parent);
  }
  if (ts.isPropertyAssignment(parent) || ts.isVariableDeclaration(parent)) return parent.name.getText();
  if (ts.isCallExpression(parent) || ts.isNewExpression(parent)) return parent.expression.getText();
  return "";
}
