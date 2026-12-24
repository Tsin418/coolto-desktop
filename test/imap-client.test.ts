import assert from "node:assert/strict";
import test from "node:test";

import { assertReadOnlyCommand, fetchHeaders, fetchStart, fetchStructure, identify, login, searchFrom, searchSince } from "../src/inbox-signals/imap/imap-commands.js";
import { ImapError, refusal } from "../src/inbox-signals/imap/imap-error.js";
import { ImapSession, type ImapOptions } from "../src/inbox-signals/imap/imap-session.js";
import { openMailSocket } from "../src/inbox-signals/imap/imap-socket.js";
import { imapValues } from "../src/inbox-signals/imap/imap-values.js";
import { fakeMailServer, type FakeMailServerOptions } from "./support/fake-mail-server.js";

const CODE = "abcdefghijklmnop";
const problem = (expected: string) => (cause: unknown): boolean => cause instanceof ImapError && cause.problem === expected;

async function withServer(options: FakeMailServerOptions, run: (
  open: (code?: string, more?: Partial<ImapOptions>) => Promise<ImapSession>, server: Awaited<ReturnType<typeof fakeMailServer>>,
) => Promise<void>): Promise<void> {
  const server = await fakeMailServer(options);
  try {
    await run((code = CODE, more = {}) => ImapSession.open(
      { host: "localhost", user: "me@example.com", code },
      { version: "0.2.0", openSocket: server.openSocket, times: { connect: 2_000, command: 400, session: 2_000 }, ...more },
    ), server);
  } finally { await server.close(); }
}

test("only whole read-only commands can be written to a mail server", () => {
  for (const command of ["CAPABILITY", "NOOP", "LOGOUT", "EXAMINE INBOX", identify("0.2.0"), login("a@b.cn", 'x"y\\z'),
    "UID SEARCH ALL", searchSince(Date.UTC(2026, 11, 3)), searchFrom(17), fetchHeaders([1, 2, 3]), fetchStructure(7),
    fetchStart(7, 262_144), fetchStart(7, 65_536, "2.1.3")]) assert.doesNotThrow(() => assertReadOnlyCommand(`A1 ${command}`), command);
  for (const command of [
    "SELECT INBOX", "STORE 1 +FLAGS (\\Seen)", "UID STORE 1 +FLAGS (\\Deleted)", "EXPUNGE", "CLOSE", "UID COPY 1 Trash", "UID MOVE 1 Trash",
    "DELETE INBOX", "CREATE x", "RENAME a b", "APPEND INBOX {3}", "IDLE", "STARTTLS", "AUTHENTICATE PLAIN", 'EXAMINE "INBOX"', "EXAMINE Sent",
    "UID FETCH 7 (BODY[])", "UID FETCH 7 (UID BODY[]<0.10>)", "UID FETCH 1:* (UID BODY.PEEK[]<0.10>)", "UID SEARCH ALL\r\nA2 EXPUNGE",
    "NOOP\nA2 DELETE INBOX", "NOOP ", "noop", 'LOGIN "a" "b" "c"', 'LOGIN "a" "b\\"', "",
  ]) assert.throws(() => assertReadOnlyCommand(`A1 ${command}`), problem("unexpected"), command);
  assert.throws(() => assertReadOnlyCommand("CAPABILITY"), problem("unexpected"));
});

test("an address or a code cannot carry a second command", () => {
  for (const value of ["a\r\nA2 DELETE INBOX", "a\nb", "a\0b", "授权码", ""]) {
    assert.throws(() => login("me@example.com", value), problem("rejected"));
    assert.throws(() => login(value, CODE), problem("rejected"));
  }
  assert.equal(login('a"b\\c', "d"), String.raw`LOGIN "a\"b\\c" "d"`);
});

for (const style of ["qq", "netease", "aliyun", "gmail"] as const) {
  test(`signs in the way ${style} asks for, and opens the inbox read-only`, () => withServer({ style, pieces: 3 }, async (open, server) => {
    const session = await open();
    assert.deepEqual(await session.examine(), { validity: "1700000000", next: 1 });
    await session.close();
    assert.deepEqual(server.commands.filter((item) => !item.startsWith("LOGIN ")).map((item) => item.split(" ", 2).join(" ")),
      [...style === "qq" ? [] : ["CAPABILITY"], 'ID ("name"', "EXAMINE INBOX", "LOGOUT"]);
  }));
}

test("a code with quotes and backslashes arrives as it was typed", () => withServer({ code: 'p"a\\ss w' }, async (open) => {
  await (await open('p"a\\ss w')).close();
}));

test("says why a mailbox could not be opened", async () => {
  await withServer({ style: "qq" }, async (open, server) => {
    await assert.rejects(open("wrong"), problem("rejected"));
    assert.equal(server.open <= 1, true);
  });
  for (const [answer, expected] of [
    ["NO [ALERT] Application-specific password required: https://support.google.com/accounts/answer/185833 (Failure)", "code_needed"],
    ["NO [ALERT] Your account is not enabled for IMAP use. Please visit your settings.", "imap_off"],
    ["NO LOGIN IMAP service is not open", "imap_off"],
    ["NO [LIMIT] LOGIN Rate limit hit", "limited"],
    ["NO [UNAVAILABLE] Temporary problem", "busy"],
    ["NO [AUTHENTICATIONFAILED] Authentication failed", "rejected"],
    [Buffer.from("NO 请使用授权码登录", "utf8").toString("latin1"), "code_needed"],
    ["BAD what", "rejected"],
  ] as const) {
    await withServer({ answer: (command, tag) => command.startsWith("LOGIN") ? `${tag} ${answer}\r\n` : undefined },
      async (open) => { await assert.rejects(open(), problem(expected), answer); });
  }
  await withServer({ answer: (command, tag) => command === "EXAMINE INBOX" ? `${tag} BAD unknown command\r\n` : undefined }, async (open, server) => {
    const session = await open();
    await assert.rejects(session.examine(), problem("not_read_only"));
    await session.close();
    assert.equal(server.commands.some((item) => /SELECT/u.test(item)), false);
  });
  assert.equal(refusal("A3 NO EXAMINE Unsafe Login. Please contact kefu@188.com for help", "not_read_only"), "unsafe");
});

test("a wrong code is not tried again because the answer also says \"later\", and a busy server is no wrong code", () => {
  for (const [answer, expected] of [
    ["A1 NO [AUTHENTICATIONFAILED] Invalid credentials, try again later", "rejected"],
    ["A1 NO Login failed: incorrect password, too many attempts", "rejected"],
    ["* BYE Authentication failed: wrong password", "rejected"],
    ["A1 NO [AUTHENTICATIONFAILED] Application-specific password required", "code_needed"],
    ["A1 NO System is busy, please try again later", "limited"],
    ["A1 NO [ALERT] Too many simultaneous connections. (Failure)", "limited"],
  ] as const) assert.equal(refusal(answer, "rejected"), expected, answer);
});

test("the numbers of a search count whatever stands behind them", () => withServer({
  answer: (command, tag) => command.startsWith("UID SEARCH") ? `* SEARCH 3 1 99999999999 2 (MODSEQ 7)\r\n${tag} OK\r\n` : undefined,
}, async (open) => {
  const session = await open();
  assert.deepEqual(await session.search("UID SEARCH ALL"), [1, 2, 3]);
  await session.close();
}));

test("an error never repeats what the server or the user wrote", () => withServer({
  answer: (command, tag) => command.startsWith("LOGIN") ? `${tag} NO bad command: ${command}\r\n` : undefined,
}, async (open) => {
  await assert.rejects(open("my-secret-code"), (cause: Error) =>
    !JSON.stringify([cause.message, cause.stack, { ...cause }]).includes("secret"));
}));

test("a certificate nobody vouches for, or of another name, is refused", async () => {
  const other = await fakeMailServer({ name: "mail.elsewhere.example" });
  try {
    await assert.rejects(ImapSession.open({ host: "localhost", user: "a", code: "b" }, { version: "1", openSocket: other.openSocket }), problem("certificate"));
    assert.deepEqual(other.commands, []);
  } finally { await other.close(); }
  // The connection the app makes cannot be talked out of the check, not even by the environment.
  const { connect } = await import("node:tls");
  const server = await fakeMailServer();
  const before = process.env.NODE_TLS_REJECT_UNAUTHORIZED;
  process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";
  try {
    const source = openMailSocket.toString();
    assert.match(source, /port:\s*993/u);
    assert.match(source, /rejectUnauthorized:\s*true/u);
    await assert.rejects(ImapSession.open({ host: "localhost", user: "a", code: "b" }, {
      version: "1", openSocket: () => connect({ host: "127.0.0.1", port: server.port, servername: "localhost", rejectUnauthorized: true }),
    }), problem("certificate"));
  } finally {
    if (before === undefined) delete process.env.NODE_TLS_REJECT_UNAUTHORIZED; else process.env.NODE_TLS_REJECT_UNAUTHORIZED = before;
    await server.close();
  }
});

test("a server that is silent, hangs up or floods does not hold the app", async () => {
  const forever = "* 1 EXISTS\r\n".repeat(5_000);
  for (const [name, answer, expected] of [
    ["silent from the start", (command: string) => command === "(connect)" ? null : undefined, "network"],
    ["silent after a command", (command: string) => command.startsWith("LOGIN") ? null : undefined, "network"],
    ["hangs up", (command: string, _tag: string, socket: { destroy(): void }) => {
      if (!command.startsWith("LOGIN")) return undefined;
      socket.destroy(); return null;
    }, "network"],
    ["says goodbye", (command: string) => command === "(connect)" ? "* BYE Too many connections\r\n" : undefined, "limited"],
    ["is not a mail server", (command: string) => command === "(connect)" ? "220 smtp ready\r\n" : undefined, "unexpected"],
    ["an endless line", (command: string) => command.startsWith("LOGIN") ? `* OK ${"x".repeat(3_000_000)}` : undefined, "too_large"],
    ["endless answers", (command: string) => command.startsWith("LOGIN") ? forever : undefined, "too_large"],
    ["a huge block announced", (command: string) => command.startsWith("LOGIN") ? "* 1 FETCH (UID 1 BODY[] {4294967295}\r\n" : undefined, "too_large"],
    ["asks for more", (command: string) => command.startsWith("LOGIN") ? "+ go on\r\n" : undefined, "unexpected"],
    ["another command's answer", (command: string) => command.startsWith("LOGIN") ? "A999 OK done\r\n" : undefined, "unexpected"],
  ] as const) {
    await withServer({ answer }, async (open) => { await assert.rejects(open(), problem(expected), name); });
  }
});

test("answers with brackets, blocks of bytes and hostile nesting", () => {
  assert.deepEqual(imapValues(['(UID 7 BODY[HEADER.FIELDS (FROM SUBJECT)] ', Buffer.from("From: a"), ' FLAGS (\\Seen) X NIL "a\\"b")']),
    [["UID", "7", "BODY[HEADER.FIELDS (FROM SUBJECT)]", Buffer.from("From: a"), "FLAGS", ["\\Seen"], "X", null, 'a"b']]);
  for (const text of ["(".repeat(5_000), ")", "(a", '("open', "[x", `(${"a ".repeat(30_000)})`]) {
    const started = performance.now();
    assert.throws(() => imapValues([text]), ImapError, text.slice(0, 20));
    assert.ok(performance.now() - started < 500);
  }
});

test("a stopped visit ends at once", () => withServer({ answer: (command) => command.startsWith("LOGIN") ? null : undefined }, async (open) => {
  const stop = new AbortController();
  setTimeout(() => stop.abort(), 30);
  const started = performance.now();
  await assert.rejects(open(CODE, { signal: stop.signal, times: { command: 60_000 } }), problem("network"));
  assert.ok(performance.now() - started < 2_000);
}));

test("a server that does not answer the goodbye holds nobody up", () => withServer({
  answer: (command) => command === "LOGOUT" ? null : undefined,
}, async (open) => {
  const session = await open(CODE, { times: { command: 60_000 } });
  await session.examine();
  const started = Date.now();
  await session.close();
  assert.ok(Date.now() - started < 10_000);
}));
