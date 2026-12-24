// Node module hooks: compile the listed .vue files for real (script setup + inline
// template, TS stripped); every other .vue import becomes a recording stub component.
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { basename } from "node:path";
import { fileURLToPath } from "node:url";

import { compileScript, parse, registerTS } from "@vue/compiler-sfc";
import ts from "typescript";

let real = new Set();
registerTS(() => ts);
// Props declared in a .ts file next to the component.
const files = { fileExists: existsSync, readFile: (file) => existsSync(file) ? readFileSync(file, "utf8") : undefined };

export function initialize(data) {
  real = new Set(data?.real ?? []);
}

export async function load(url, context, next) {
  // Styles have no meaning without a browser.
  if (url.endsWith(".css")) return { format: "module", source: "", shortCircuit: true };
  if (!url.endsWith(".vue")) return next(url, context);
  const path = fileURLToPath(url);
  const name = basename(path, ".vue");
  const source = real.has(name) ? compile(path) : stub(name);
  return { format: "module", source, shortCircuit: true };
}

function compile(path) {
  const { descriptor } = parse(readFileSync(path, "utf8"), { filename: path });
  const id = createHash("sha256").update(path).digest("hex").slice(0, 8);
  const script = compileScript(descriptor, { id, inlineTemplate: true, fs: files });
  let code = ts.transpileModule(script.content, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  // runtime-dom's Transition needs a browser; render its slot directly instead.
  if (/\bTransition as _Transition\b/u.test(code)) {
    code = code.replace(/\bTransition as _Transition\s*,?/u, "");
    code += "\nconst _Transition = (_props, { slots }) => slots.default ? slots.default() : null;\n";
  }
  // A teleported list stays where it is written: there is no page body to move it to.
  if (/\bTeleport as _Teleport\b/u.test(code)) {
    code = code.replace(/\bTeleport as _Teleport\s*,?/u, "");
    code += "\nconst _Teleport = (_props, { slots }) => slots.default ? slots.default() : null;\n";
  }
  return code;
}

function stub(name) {
  return `
import { defineComponent, h, onUnmounted } from "vue";
export default defineComponent({
  name: ${JSON.stringify(name)},
  inheritAttrs: false,
  setup(_props, { attrs, slots }) {
    const active = ((globalThis.__trackerStubs ??= {})[${JSON.stringify(name)}] ??= new Set());
    active.add(attrs);
    onUnmounted(() => active.delete(attrs));
    return () => h("stub-${name.toLowerCase()}", slots.default?.());
  },
});
`;
}
