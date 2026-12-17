import { register } from "node:module";

/**
 * Minimal "electron" stand-in so main-process browser modules can be imported under node --test.
 * Import this module before dynamically importing the module under test; tests may replace
 * members (e.g. WebContentsView) on browserElectronStub() before that import.
 */
const globals = globalThis as Record<string, unknown>;
if (!globals.__cooltoBrowserElectronStub) {
  globals.__cooltoBrowserElectronStub = {
    app: { isPackaged: false, on() {}, getPath: () => "C:/tmp" },
    BrowserWindow: class {},
    WebContentsView: class {},
    dialog: { showOpenDialog: async () => ({ canceled: true, filePaths: [] }) },
    session: {
      fromPartition: () => ({
        setPermissionCheckHandler() {}, setPermissionRequestHandler() {}, on() {},
      }),
    },
    Menu: { buildFromTemplate: () => ({ popup() {} }) },
    clipboard: { writeText() {} },
    shell: { openExternal: async () => undefined },
  };
  const stubSource = "const s = globalThis.__cooltoBrowserElectronStub; export const { app, BrowserWindow, WebContentsView, dialog, session, Menu, clipboard, shell } = s; export default s;";
  const stubUrl = `data:text/javascript,${encodeURIComponent(stubSource)}`;
  register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
    if (specifier === "electron") return { url: ${JSON.stringify(stubUrl)}, shortCircuit: true };
    return next(specifier, context);
  }`)}`);
}

export function browserElectronStub(): Record<string, unknown> {
  return globals.__cooltoBrowserElectronStub as Record<string, unknown>;
}
