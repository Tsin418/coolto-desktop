import assert from "node:assert/strict";
import test from "node:test";

import { fetchMailJson, MailHttpError } from "../src/inbox-signals/mail-http.js";

type Reply = { status: number; headers?: Record<string, string> };

function mockFetch(replies: Reply[]): { attempts: () => number; restore: () => void } {
  const original = globalThis.fetch;
  let attempts = 0;
  globalThis.fetch = (async () => {
    const reply = replies[Math.min(attempts, replies.length - 1)] ?? { status: 200 };
    attempts += 1;
    const body = reply.status === 200 ? { ok: true } : { error: { code: reply.status } };
    return Response.json(body, { status: reply.status, ...(reply.headers ? { headers: reply.headers } : {}) });
  }) as typeof fetch;
  return { attempts: () => attempts, restore: () => { globalThis.fetch = original; } };
}

function recorder(): { waits: number[]; sleep: (ms: number) => Promise<void> } {
  const waits: number[] = [];
  return { waits, sleep: async (ms: number) => { waits.push(ms); } };
}

const URL_ = "https://gmail.googleapis.com/gmail/v1/users/me/profile";

test("fetchMailJson retries 429 after the Retry-After seconds", async () => {
  const { attempts, restore } = mockFetch([{ status: 429, headers: { "Retry-After": "2" } }, { status: 200 }]);
  const { waits, sleep } = recorder();
  try {
    assert.deepEqual(await fetchMailJson(URL_, "token", {}, { sleep }), { ok: true });
    assert.deepEqual(waits, [2_000]);
    assert.equal(attempts(), 2);
  } finally { restore(); }
});

test("fetchMailJson retries 503 after a Retry-After HTTP date", async () => {
  const later = new Date(Date.now() + 3_000).toUTCString();
  const { restore } = mockFetch([{ status: 503, headers: { "Retry-After": later } }, { status: 200 }]);
  const { waits, sleep } = recorder();
  try {
    await fetchMailJson(URL_, "token", {}, { sleep });
    assert.equal(waits.length, 1);
    assert.ok((waits[0] ?? -1) > 1_000 && (waits[0] ?? 0) <= 3_000, `wait ${waits[0]}`);
  } finally { restore(); }
});

test("fetchMailJson gives up after three retries with growing backoff", async () => {
  const { attempts, restore } = mockFetch([{ status: 429 }]);
  const { waits, sleep } = recorder();
  try {
    await assert.rejects(fetchMailJson(URL_, "token", {}, { sleep }),
      (error: unknown) => error instanceof MailHttpError && error.status === 429);
    assert.equal(attempts(), 4);
    assert.equal(waits.length, 3);
    assert.ok(waits.every((wait, index) => index === 0 || wait > (waits[index - 1] ?? 0)), `${waits}`);
  } finally { restore(); }
});

test("fetchMailJson does not wait longer than the cap when Retry-After asks for it", async () => {
  const { attempts, restore } = mockFetch([{ status: 429, headers: { "Retry-After": "3600" } }, { status: 200 }]);
  const { waits, sleep } = recorder();
  try {
    await assert.rejects(fetchMailJson(URL_, "token", {}, { sleep }),
      (error: unknown) => error instanceof MailHttpError && error.status === 429);
    assert.deepEqual(waits, []);
    assert.equal(attempts(), 1);
  } finally { restore(); }
});

test("fetchMailJson does not retry other failures", async () => {
  const { attempts, restore } = mockFetch([{ status: 500 }, { status: 200 }]);
  const { waits, sleep } = recorder();
  try {
    await assert.rejects(fetchMailJson(URL_, "token", {}, { sleep }),
      (error: unknown) => error instanceof MailHttpError && error.status === 500);
    assert.equal(attempts(), 1);
    assert.deepEqual(waits, []);
  } finally { restore(); }
});

test("fetchMailJson stops a Retry-After wait when the caller aborts", async () => {
  const { attempts, restore } = mockFetch([{ status: 503, headers: { "Retry-After": "20" } }, { status: 200 }]);
  const controller = new AbortController();
  const started = Date.now();
  setTimeout(() => controller.abort(new Error("poll cancelled")), 20);
  try {
    await assert.rejects(fetchMailJson(URL_, "token", {}, { signal: controller.signal }), /poll cancelled/u);
    assert.ok(Date.now() - started < 2_000, "abort must interrupt the wait");
    assert.equal(attempts(), 1);
  } finally { restore(); }
});
