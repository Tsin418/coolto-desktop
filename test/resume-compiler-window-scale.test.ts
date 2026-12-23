import assert from "node:assert/strict";
import test from "node:test";

import { browserElectronStub } from "./support/browser-electron-stub.js";

// Chromium snaps lines to the monitor's pixels, so the same resume measured 0.955 of the page at
// 100% display scaling and 0.9476 at 200%, while the printed PDF was identical on both. A hidden
// window was also throttled to one frame a second, and every compile waits for three.
interface WindowOptions {
  show: boolean;
  webPreferences: { offscreen?: { deviceScaleFactor?: number }; sandbox: boolean; contextIsolation: boolean };
}
type Listener = (event: { sender: unknown }, response: unknown) => void;

test("a resume is compiled at one fixed scale, whatever the monitor uses", async (t) => {
  const created: WindowOptions[] = [];
  const printed: Array<Record<string, unknown>> = [];
  let respond: Listener | undefined;
  const ipcMain = {
    on: (_channel: string, listener: Listener) => { respond = listener; },
    removeListener: () => undefined,
  };
  browserElectronStub().BrowserWindow = class {
    readonly webContents = {
      setWindowOpenHandler() {}, on() {}, getURL: () => "",
      printToPDF: async (options: Record<string, unknown>) => { printed.push(options); return new Uint8Array(); },
      session: { webRequest: { onBeforeRequest() {} } },
      send: (_channel: string, request: { requestId: string }) => {
        respond?.({ sender: this.webContents }, { requestId: request.requestId, result: { qualified: true } });
      },
    };
    constructor(options: WindowOptions) { created.push(options); }
    on() {}
    isDestroyed() { return false; }
    destroy() {}
    async loadFile() {}
  };
  const saved = process.env.RESUME_RENDERER_DIR;
  process.env.RESUME_RENDERER_DIR = "C:/tmp/resume-renderer";
  t.after(() => {
    if (saved === undefined) delete process.env.RESUME_RENDERER_DIR;
    else process.env.RESUME_RENDERER_DIR = saved;
  });
  const { ElectronResumeCompilerService } = await import("../src/desktop/main/resume-compiler-service.js");
  const service = new ElectronResumeCompilerService(ipcMain as never);
  assert.deepEqual(await service.compile({} as never), { qualified: true });
  // Without tags a PDF has neither a language nor a reading order.
  await service.compileForPdf({} as never);
  assert.equal(printed[0]!.generateTaggedPDF, true);
  service.dispose();

  assert.equal(created.length, 1);
  assert.deepEqual(created[0]!.webPreferences.offscreen, { deviceScaleFactor: 1 });
  assert.equal(created[0]!.show, false);
  assert.equal(created[0]!.webPreferences.sandbox, true);
  assert.equal(created[0]!.webPreferences.contextIsolation, true);
});
