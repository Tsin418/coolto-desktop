import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { register } from "node:module";
import { tmpdir } from "node:os";
import test from "node:test";

// Pushed events (agent:event, updates:event) carry error text straight to the
// renderer, which must never see an absolute path.
(globalThis as Record<string, unknown>).__cooltoIpcEventsStub = {
  app: { getPath: () => tmpdir(), getVersion: () => "0.0.0-test", isPackaged: false },
};
const stubSource = "const stub = globalThis.__cooltoIpcEventsStub; export const app = stub.app;";
const stubUrl = `data:text/javascript,${encodeURIComponent(stubSource)}`;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  if (specifier === "electron") return { url: ${JSON.stringify(stubUrl)}, shortCircuit: true };
  return next(specifier, context);
}`)}`);

const { AgentRuntimeEvents } = await import("../src/desktop/main/agent-runtime-events.js");
const { ElectronUpdateService } = await import("../src/desktop/main/update/electron-update-service.js");

const ABSOLUTE_PATH = /[A-Za-z]:[\\/]|\\\\|\/(?:Users|home|private|var|tmp)\//u;
function nodeSystemError(code: string, text: string, syscall: string, path: string) {
  return Object.assign(new Error(`${code}: ${text}, ${syscall} '${path}'`), { code, syscall, path });
}
const noop = (): unknown => new Proxy({}, { get: () => () => undefined });

function runtimeEvents(syncFailure: unknown) {
  const sent: Array<{ conversationId: string; event: Record<string, unknown> }> = [];
  let listener: ((event: Record<string, unknown>) => Promise<void>) | undefined;
  const target = { isDestroyed: () => false, send: (_channel: string, payload: never) => sent.push(payload) };
  const resumeDrafts = { withArtifactOperationLock: async () => { throw syncFailure; } };
  const events = new AgentRuntimeEvents(target as never, {} as never, resumeDrafts as never, noop() as never, {} as never);
  events.subscribe("conv-1", {
    agent: { subscribe: (fn: typeof listener) => { listener = fn; }, runGuardStopReason: undefined },
    matchReportStore: { getLatest: () => undefined },
    workspaceStore: { latest: () => ({ candidateId: "cand-1", status: "draft", structure: { sections: [] } }) },
    artifactIdByCandidate: new Map([["cand-1", "artifact-1"]]),
  } as never);
  return { sent, emit: (event: Record<string, unknown>) => listener!(event) };
}

test("a resume draft save failure is pushed with the file name only", async () => {
  const failure = nodeSystemError("EBUSY", "resource busy or locked", "open",
    "C:\\Users\\alice\\AppData\\Roaming\\Coolto\\resume-drafts\\scope\\draft-1.coolto");
  const { sent, emit } = runtimeEvents(failure);
  await assert.rejects(emit({ type: "tool.completed", callId: "c1", name: "apply_resume_content", isError: false }),
    (error: unknown) => error === failure);
  const saveFailed = sent.find((item) => item.event.type === "resume.draft.save-failed");
  assert.deepEqual(saveFailed?.event, {
    type: "resume.draft.save-failed",
    message: "EBUSY: resource busy or locked, open 'draft-1.coolto'",
  });
});

test("forwarded tool and run errors carry no absolute path; other events pass through as-is", async () => {
  const { sent, emit } = runtimeEvents(undefined);
  await emit({
    type: "tool.completed", callId: "c2", name: "read_uploaded_file", isError: true,
    error: "ENOENT: no such file or directory, open '/Users/alice/Documents/Resume 2026.pdf'",
  });
  await emit({ type: "run.failed", message: "EPERM: operation not permitted, mkdir '/home/alice/.config/Coolto/agent'" });
  const delta = { type: "message.delta", text: "简历已更新" };
  await emit(delta);
  assert.equal(sent[0]?.event.error, "ENOENT: no such file or directory, open 'Resume 2026.pdf'");
  assert.equal(sent[1]?.event.message, "EPERM: operation not permitted, mkdir 'agent'");
  assert.equal(sent[2]?.event, delta);
  for (const item of sent) assert.doesNotMatch(JSON.stringify(item), ABSOLUTE_PATH);
});

class FakeUpdateDriver extends EventEmitter {
  public autoDownload = false;
  public forceDevUpdateConfig = false;
  public checkFailure: unknown;
  public setFeedURL(): void {}
  public quitAndInstall(): void {}
  public async checkForUpdates(): Promise<unknown> {
    if (this.checkFailure) throw this.checkFailure;
    return null;
  }
}
function updateService(driver: FakeUpdateDriver, platform: NodeJS.Platform) {
  const service = new ElectronUpdateService(driver as never, {
    feedUrl: "https://updates.example.invalid", currentVersion: () => "1.1.0", isPackaged: true,
    exePath: () => "/Applications/Coolto.app/Contents/MacOS/Coolto", stagingRoot: tmpdir(),
    quit: () => {}, platform,
  });
  const pushed: Array<{ message: string | null }> = [];
  service.subscribe((state) => pushed.push(state));
  service.init();
  return { service, pushed };
}

test("an updater error state pushed to the renderer carries no absolute path", async () => {
  const macDriver = new FakeUpdateDriver();
  const mac = updateService(macDriver, "darwin");
  const staging = "/Users/alice/Library/Application Support/Coolto/update-staging/1.2.0";
  macDriver.emit("error", new Error(
    `Command failed: ditto -x -k ${staging}/update.zip ${staging}\nditto: Couldn't read PKZip signature`,
  ));
  assert.equal(mac.pushed.at(-1)?.message, "Command failed: ditto -x -k update.zip 1.2.0\nditto: Couldn't read PKZip signature");

  const driver = new FakeUpdateDriver();
  driver.checkFailure = nodeSystemError("EPERM", "operation not permitted", "open",
    "C:\\Users\\alice\\AppData\\Local\\coolto-updater\\pending\\Coolto-Setup-1.2.0.exe");
  const win = updateService(driver, "win32");
  await win.service.checkForUpdates("manual");
  assert.equal(win.service.getState().message, "EPERM: operation not permitted, open 'Coolto-Setup-1.2.0.exe'");
  for (const state of [...mac.pushed, ...win.pushed]) assert.doesNotMatch(String(state.message), ABSOLUTE_PATH);
});
