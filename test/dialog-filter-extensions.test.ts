import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { register } from "node:module";
import { join } from "node:path";
import test from "node:test";

// Electron documents dialog filter extensions as dot-free ("png", not ".png");
// the macOS save panel only matches the last extension component.
const calls: Array<{ filters?: Array<{ extensions: string[] }>; defaultPath?: string }> = [];
(globalThis as Record<string, unknown>).__cooltoDialogElectronStub = {
  app: { getPath: () => join("home", "Documents") },
  dialog: {
    showSaveDialog: async (_window: unknown, options: (typeof calls)[number]) => {
      calls.push(options);
      return { canceled: true };
    },
  },
  BrowserWindow: class {},
};
const stubSource = "const stub = globalThis.__cooltoDialogElectronStub; export const app = stub.app; export const dialog = stub.dialog; export const BrowserWindow = stub.BrowserWindow;";
const stubUrl = `data:text/javascript,${encodeURIComponent(stubSource)}`;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  if (specifier === "electron") return { url: ${JSON.stringify(stubUrl)}, shortCircuit: true };
  return next(specifier, context);
}`)}`);

const { ElectronExportSaveDialog } = await import("../src/desktop/main/privacy/electron-export-save-dialog.js");
const { buildFileFilters } = await import("../src/desktop/main/browser/browser-file-uploader.js");

function assertDotFree(extensions: string[]): void {
  for (const extension of extensions) {
    assert.ok(extension === "*" || /^[a-z0-9]+$/iu.test(extension), `bad filter extension "${extension}"`);
  }
}

test("data export save dialog uses a dot-free filter but keeps the full suggested name", async () => {
  const name = "coolto-export-v1-20261210.coolto-export.json";
  await new ElectronExportSaveDialog({} as never).choosePath(name);
  const options = calls.at(-1)!;
  for (const filter of options.filters ?? []) assertDotFree(filter.extensions);
  assert.ok(options.defaultPath?.endsWith(name));
});

test("page upload filters keep only the last extension component", () => {
  const filters = buildFileFilters(".tar.gz, .PDF, application/pdf, image/*, .docx");
  assert.deepEqual(filters[0]?.extensions, ["gz", "pdf", "docx"]);
  for (const filter of filters) assertDotFree(filter.extensions);
});

test("no main-process dialog filter lists a dotted extension", async () => {
  const root = new URL("../src/desktop/main/", import.meta.url);
  const entries = await readdir(root, { recursive: true });
  for (const entry of entries.filter((path) => path.endsWith(".ts"))) {
    const source = await readFile(new URL(entry.split("\\").join("/"), root), "utf8");
    for (const match of source.matchAll(/extensions:\s*\[([^\]]*)\]/gu)) {
      for (const literal of match[1]!.matchAll(/"([^"]*)"/gu)) {
        assert.ok(!literal[1]!.includes("."), `${entry}: dotted filter extension "${literal[1]}"`);
      }
    }
  }
});
