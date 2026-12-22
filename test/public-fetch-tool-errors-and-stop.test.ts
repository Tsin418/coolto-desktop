import assert from "node:assert/strict";
import test from "node:test";

import { fetchPublicHttpsText } from "../src/net/fetch-public-https-text.js";
import { createFetchPublicHttpsTextTool } from "../src/tools/fetch-public-https-text.js";

const publicLookup = async () => [{ address: "8.8.8.8" }];

// pi-agent-core marks a tool result as an error only when the tool throws.
test("a page that cannot be read reaches the Agent as a tool error", async () => {
  const tool = createFetchPublicHttpsTextTool();
  await assert.rejects(tool.execute("call-1", { url: "https://127.0.0.1/role" }), /不能抓取内网或本机地址/u);
  await assert.rejects(tool.execute("call-2", { url: "http://jobs.example.com/role" }), /只允许 HTTPS/u);
});

test("stopping the Agent stops the request that is under way", async () => {
  const stop = new AbortController();
  let requested: AbortSignal | null | undefined;
  const reading = fetchPublicHttpsText("https://jobs.example.com/role", {
    lookup: publicLookup,
    fetch: (_url, init) => new Promise((_resolve, reject) => {
      requested = init.signal;
      init.signal?.addEventListener("abort", () => reject(new Error("socket closed")));
      setTimeout(() => stop.abort(), 10);
    }),
    signal: stop.signal,
  });
  await assert.rejects(reading, { name: "AbortError" });
  assert.equal(requested?.aborted, true);
});

test("stopping while the name is still being looked up sends no request", async () => {
  const stop = new AbortController();
  let fetched = false;
  const reading = fetchPublicHttpsText("https://jobs.example.com/role", {
    lookup: () => new Promise((resolve) => {
      stop.abort();
      setTimeout(() => resolve([{ address: "8.8.8.8" }]), 5);
    }),
    fetch: async () => { fetched = true; return new Response("never"); },
    signal: stop.signal,
  });
  await assert.rejects(reading, { name: "AbortError" });
  await new Promise((resolve) => setTimeout(resolve, 15));
  assert.equal(fetched, false);
});

test("a signal that is already aborted stops the tool before it starts", async () => {
  const tool = createFetchPublicHttpsTextTool();
  await assert.rejects(
    tool.execute("call-3", { url: "https://jobs.example.com/role" }, AbortSignal.abort()),
    { name: "AbortError" },
  );
});

test("a slow or unreachable site says so in plain words", async () => {
  await assert.rejects(fetchPublicHttpsText("https://jobs.example.com/role", {
    lookup: publicLookup,
    fetch: async () => { throw Object.assign(new Error("The operation was aborted due to timeout"), { name: "TimeoutError" }); },
  }), /网页太久没有响应/u);
  await assert.rejects(fetchPublicHttpsText("https://jobs.example.com/role", {
    lookup: publicLookup,
    fetch: async () => { throw Object.assign(new Error("connect ECONNREFUSED 8.8.8.8:443"), { code: "ECONNREFUSED" }); },
  }), (error: Error) => /无法连接到这个网站/u.test(error.message) && !/8\.8\.8\.8/u.test(error.message));
});
