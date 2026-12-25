import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test, { type TestContext } from "node:test";

import { ElectronMaterialOcrWorker } from "../src/desktop/main/material/material-ocr-worker.js";
import { endSoonAfterQuit } from "../src/desktop/main/quit-finish.js";
import type { MaterialOcrRequest, MaterialOcrResult } from "../src/material/material-ocr-service.js";
import { oneOcrAtATime } from "../src/material/ocr-turns.js";

class FakeProcess extends EventEmitter {
  readonly sent: MaterialOcrRequest[] = [];
  killed = false;
  postMessage(message: unknown): void { this.sent.push(message as MaterialOcrRequest); }
  kill(): boolean { this.killed = true; return true; }
  say(extra: Record<string, unknown>): void {
    const { jobId, generation } = this.sent.at(-1)!;
    this.emit("message", { jobId, generation, ...extra });
  }
}

const RESULT: MaterialOcrResult = { text: "文字", overallConfidence: 0.9, segments: [], engine: { name: "fake", version: "1" } };

function setup(t: TestContext) {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1_000_000 });
  t.mock.method(console, "error", () => undefined);
  const processes: FakeProcess[] = [];
  const worker = new ElectronMaterialOcrWorker("unused", () => {
    const next = new FakeProcess();
    processes.push(next);
    return next;
  });
  return { worker, processes, current: () => processes.at(-1)! };
}

function request(jobId: string, time = 600_000): MaterialOcrRequest {
  return {
    jobId, materialId: "mat", contentHash: "a".repeat(64), contentVersion: 1, mediaKind: "png", generation: 1,
    bytes: new Uint8Array([1]), deadlineAt: new Date(Date.now() + time).toISOString(),
  };
}

for (const [step, limit] of [["start", 30_000], ["picture", 60_000], ["engine", 30_000], ["page", 90_000]] as const) {
  test(`a process stuck at step ${step} is replaced and the job is done by the next one`, async (t) => {
    const { worker, processes, current } = setup(t);
    const done = worker.process(request("a"));
    if (step !== "start") current().say({ stage: step });
    t.mock.timers.tick(limit - 1);
    assert.equal(processes.length, 1);
    t.mock.timers.tick(1);
    assert.equal(processes[0]!.killed, true);
    assert.equal(processes.length, 2);
    assert.deepEqual(current().sent, processes[0]!.sent, "the same job, so there is one result");
    // What the old process still says does not count.
    processes[0]!.say({ result: { ...RESULT, text: "late" } });
    current().say({ result: RESULT });
    assert.equal((await done).text, "文字");
    t.mock.timers.tick(600_000);
    assert.equal(processes.length, 2);
  });
}

test("each finished page gives the next one its own time", async (t) => {
  const { worker, processes, current } = setup(t);
  const done = worker.process(request("a"));
  for (let page = 0; page < 5; page += 1) {
    current().say({ stage: "page" });
    t.mock.timers.tick(89_000);
  }
  current().say({ result: RESULT });
  await done;
  assert.equal(processes.length, 1);
});

test("a second stall ends the job with a message that asks to try again, and the next job starts fresh", async (t) => {
  const { worker, processes, current } = setup(t);
  const done = worker.process(request("a"));
  const failed = assert.rejects(done, /识别没有完成，请重试/u);
  t.mock.timers.tick(30_000);
  t.mock.timers.tick(30_000);
  await failed;
  assert.deepEqual(processes.map((item) => item.killed), [true, true]);

  const next = worker.process(request("b"));
  assert.equal(processes.length, 3);
  current().say({ result: RESULT });
  await next;
});

test("a process that exits during a job is replaced once", async (t) => {
  const { worker, processes, current } = setup(t);
  const done = worker.process(request("a"));
  const failed = assert.rejects(done, /识别没有完成，请重试/u);
  current().emit("exit", 1);
  assert.equal(processes.length, 2);
  current().emit("exit", 1);
  await failed;
  assert.equal(processes.length, 2);
});

test("cancelling ends the process that works on the job", async (t) => {
  const { worker, processes } = setup(t);
  const done = worker.process(request("a"));
  const cancelled = assert.rejects(done, /已取消识别/u);
  await worker.cancel("other");
  assert.equal(processes[0]!.killed, false);
  await worker.cancel("a");
  await cancelled;
  assert.equal(processes[0]!.killed, true);
  t.mock.timers.tick(600_000);
  assert.equal(processes.length, 1);
});

test("the document time still ends a job, and closing ends the process", async (t) => {
  const { worker, current } = setup(t);
  const long = assert.rejects(worker.process(request("a", 20_000)), /600 秒/u);
  t.mock.timers.tick(20_000);
  await long;
  const open = assert.rejects(worker.process(request("b")), /已关闭/u);
  const running = current();
  await worker.close();
  await open;
  assert.equal(running.killed, true);
});

test("a job cancelled while it waits for its turn never starts", async () => {
  const started: string[] = [];
  let finish = (): void => undefined;
  const turns = oneOcrAtATime({
    process: (job) => new Promise((resolve) => { started.push(job.jobId); finish = () => resolve(RESULT); }),
    cancel: async () => undefined,
    close: async () => undefined,
  });
  const first = turns.process(request("first"));
  const second = assert.rejects(turns.process(request("second")), /已取消识别/u);
  const third = turns.process(request("third"));
  await new Promise((resolve) => setImmediate(resolve));
  await turns.cancel("second");
  await second;
  finish();
  await first;
  await new Promise((resolve) => setImmediate(resolve));
  finish();
  await third;
  assert.deepEqual(started, ["first", "third"]);
});

test("a recognition that runs while Coolto quits starts no new process", async (t) => {
  const { worker, processes, current } = setup(t);
  let settled = false;
  void worker.process(request("a")).finally(() => { settled = true; });
  const app = new EventEmitter();
  endSoonAfterQuit(app as unknown as Parameters<typeof endSoonAfterQuit>[0], true,
    { platform: "linux", pid: 1, setPriority: () => undefined, kill: () => undefined });
  app.emit("quit");
  current().emit("exit", 0);
  await Promise.resolve();
  assert.equal(processes.length, 1);
  assert.equal(settled, false, "the job is not reported as failed, so the next start takes it up again");
});
