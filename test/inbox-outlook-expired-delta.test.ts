import assert from "node:assert/strict";
import test from "node:test";

import type { MailConnection } from "../src/inbox-signals/inbox-signal-types.js";
import { OutlookInboxAdapter } from "../src/inbox-signals/outlook-inbox-adapter.js";

// Graph drops Outlook delta tokens after a while. The stored link then fails on every poll,
// so mail sync stayed dead until the task was recreated.
const outlook: MailConnection = {
  id: "outlook-1", provider: "outlook", accountEmail: "me@example.com",
  accessToken: async () => "graph-token",
};
const FOLDER = "https://graph.microsoft.com/v1.0/me/mailFolders('AQMkAD')/messages/delta";
const FRESH = `${FOLDER}?$deltatoken=new`;
const message = (id: string) => ({
  id, internetMessageId: `<${id}@example.com>`, receivedDateTime: "2026-12-10T10:00:00Z",
  from: { emailAddress: { address: "hr@acme.example" } }, subject: "Interview",
  body: { contentType: "text", content: "Interview on Monday" }, isDraft: false,
});

async function poll(cursor: string, respond: (url: string) => Response) {
  const urls: string[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request) => {
    urls.push(String(input));
    return respond(String(input));
  }) as typeof fetch;
  try {
    const page = await new OutlookInboxAdapter()
      .fetch({ connection: outlook, cursor, maxResults: 10 })
      .catch((error: unknown) => error as Error);
    return { page, urls };
  } finally { globalThis.fetch = original; }
}

const failure = (status: number, code: string) =>
  Response.json({ error: { code, message: "The sync state generation is not found." } }, { status });

for (const [status, code] of [
  [410, "SyncStateNotFound"], [410, "resyncRequired"], [400, "syncStateNotFound"], [404, "ErrorItemNotFound"],
] as const) {
  test(`an Outlook cursor refused with ${status} ${code} restarts the 30-day listing`, async () => {
    const { page, urls } = await poll(`${FOLDER}?$deltatoken=old`, (url) => url.includes("=old")
      ? failure(status, code)
      : Response.json({ value: [message("m-1")], "@odata.deltaLink": FRESH }));
    assert.ok(!(page instanceof Error), String(page));
    assert.equal(page.cursor, new URL(FRESH).toString());
    assert.deepEqual(page.messages.map((item) => item.sourceMessageId), ["m-1"]);
    assert.equal(urls.length, 2);
    assert.match(decodeURIComponent(urls[1]!), /mailFolders\/inbox\/messages\/delta\?.*receivedDateTime\+ge\+/u);
  });
}

test("a token that expires between two pages restarts without duplicating the first page", async () => {
  const { page } = await poll(`${FOLDER}?$deltatoken=old`, (url) => {
    if (url.includes("=old")) {
      return Response.json({ value: [message("m-1")], "@odata.nextLink": `${FOLDER}?$skiptoken=gone` });
    }
    if (url.includes("=gone")) return failure(410, "SyncStateNotFound");
    return Response.json({ value: [message("m-1"), message("m-2")], "@odata.deltaLink": FRESH });
  });
  assert.ok(!(page instanceof Error), String(page));
  assert.deepEqual(page.messages.map((item) => item.sourceMessageId), ["m-1", "m-2"]);
});

test("other failures keep the cursor instead of starting over", async () => {
  for (const [status, code] of [[401, "InvalidAuthenticationToken"], [403, "ErrorAccessDenied"], [500, "InternalServerError"]] as const) {
    const { page, urls } = await poll(`${FOLDER}?$deltatoken=old`, () => failure(status, code));
    assert.match(String(page), new RegExp(`Mail API ${status}`, "u"));
    assert.equal(urls.length, 1);
  }
});

test("a listing that is refused too is reported once, not retried in a loop", async () => {
  const { page, urls } = await poll(`${FOLDER}?$deltatoken=old`, () => failure(404, "MailboxNotEnabledForRESTAPI"));
  assert.match(String(page), /Mail API 404/u);
  assert.equal(urls.length, 2);
});
