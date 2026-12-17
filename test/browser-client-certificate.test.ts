import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

import { denyClientCertificateSelection } from "../src/desktop/main/browser/browser-client-certificate.js";

// Without a 'select-client-certificate' listener Electron hands the first OS client certificate
// (Windows CurrentUser\My / macOS keychain identity) to any HTTPS server that asks for one.
test("client certificate requests are answered with no certificate", () => {
  const app = new EventEmitter();
  denyClientCertificateSelection(app as never);
  let prevented = false;
  const calls: unknown[][] = [];
  const certificates = [{ subjectName: "CN=corp-user" }, { subjectName: "CN=bank-token" }];
  app.emit("select-client-certificate",
    { preventDefault: () => { prevented = true; } },
    { id: 7 }, "https://tls-client-auth.example:443", certificates,
    (...args: unknown[]) => { calls.push(args); });
  assert.equal(prevented, true, "Electron's first-certificate default is prevented");
  assert.equal(calls.length, 1, "the request is answered instead of hanging");
  assert.equal(calls[0]![0], undefined, "no certificate is sent");
});

test("the main process registers the denial at app level for every webContents", () => {
  const source = readFileSync(join(process.cwd(), "src", "desktop", "main", "index.ts"), "utf8");
  assert.match(source, /^denyClientCertificateSelection\(app\);$/mu);
});
