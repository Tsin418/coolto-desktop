import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { setLocale, translate } from "../src/desktop/renderer/src/i18n/locale.js";
import { createSyncNowTool } from "../src/tools/sync-now.js";
import { hostTexts, RENDERER_ROOT, rendererTexts } from "./support/renderer-text.js";

// The open-source build has no Coolto account, no Coolto server and no sync. Its interface
// must not speak of them, except to say that they are not there.
const FALSE_WORDS = /云(?!端智能)|服务端|服务器|同步|Outbox|登录|联网|账号/u;
const FALSE_ENGLISH = /\b(?:cloud|servers?|sync\w*|outbox|sign(?:ed)?[ -](?:in|out)|log(?:ged)? (?:in|out)|accounts?)\b/iu;

const TRUE_STATEMENTS = [
  /不连接 Coolto 云/u, /不会经过 Coolto 云/u, /没有登录账号/u,
  // The system calendar and mailboxes are real services the user connects.
  /Calendar/u, /邮箱|邮件/u,
  // The user's credentials for other services stay out of model requests and are cleared.
  /登录凭据/u,
  // The user's own account with the company that runs the model.
  /模型服务账户/u,
  // The phrase the user types to confirm a deletion.
  /DELETE MY ACCOUNT/u,
];

/** Demo data, and the sign-in and credit screens, which nothing in this build opens. */
const NOT_SHOWN = /^lib\/|-qa\/|^onboarding\/onboarding-sample-|^credits\/|^components\/(?:LoginScreen|Credit|InsufficientCredits)/u;

const texts = rendererTexts(NOT_SHOWN);

test("the interface does not speak of a cloud, a server, sync or signing in", () => {
  const offenders = texts
    .filter(({ text }) => FALSE_WORDS.test(text) && !TRUE_STATEMENTS.some((statement) => statement.test(text)))
    .map(({ text, at }) => `${at} ${JSON.stringify(text)}`);
  assert.deepEqual(offenders, []);
});

test("neither does its English version", () => {
  setLocale("en-US");
  try {
    const offenders = texts
      .filter(({ text }) => !TRUE_STATEMENTS.some((statement) => statement.test(text)))
      .map(({ text, at }) => ({ at, english: translate(text) }))
      .filter(({ english }) => FALSE_ENGLISH.test(english))
      .map(({ at, english }) => `${at} ${JSON.stringify(english)}`);
    assert.deepEqual(offenders, []);
  } finally { setLocale("zh-CN"); }
});

test("the screens left out are really not opened by the app", () => {
  const app = readFileSync(`${RENDERER_ROOT}/App.vue`, "utf8");
  assert.doesNotMatch(app, /<(?:LoginScreen|CreditsHost|CreditDialog|InsufficientCreditsDialog)\b/u);
});

/** Where the main process words cards, errors and tools that the user or the Agent reads. */
const HOST_FILES = [
  "src/experience/history-model.ts",
  "src/experience/maintenance-approval.ts",
  "src/resume/material/experience-sync-approval.ts",
  "src/inbox-signals/inbox-action-approval.ts",
  "src/desktop/main/agent-task/agent-task-approval.ts",
  "src/desktop/main/tracker/tracker-recovery-service.ts",
  "src/desktop/main/tracker/tracker-store-utils.ts",
  "src/desktop/main/application-library/application-delete-cascade.ts",
  "src/desktop/main/experience-library/experience-proposal-service.ts",
  "src/desktop/main/sync/sync-recovery-store.ts",
  "src/tools/resume-tools.ts",
  "src/tools/find-resume-reuse-candidates.ts",
  "src/tools/get-current-user.ts",
  "src/tools/get-experience.ts",
  "src/tools/application-submission-tools.ts",
];
const INTERNAL_WORDS = /LocalSyncStore|\bBE\d|\bcredit\b/iu;

test("cards, errors and tool descriptions of the main process do not either", () => {
  const offenders = HOST_FILES.flatMap(hostTexts)
    // Messages about a damaged approval payload name the module, not something the user did.
    .filter(({ text }) => !/^经历同步审批/u.test(text))
    .filter(({ text }) => FALSE_WORDS.test(text) || INTERNAL_WORDS.test(text))
    .filter(({ text }) => !TRUE_STATEMENTS.slice(0, 3).some((statement) => statement.test(text)))
    .map(({ text, at }) => `${at} ${JSON.stringify(text)}`);
  assert.deepEqual(offenders, []);
});

test("the sync_now tool does not promise an upload", () => {
  const tool = createSyncNowTool(async () => ({ ok: true, message: "" }));
  assert.doesNotMatch(tool.label, /云端|同步/u);
  assert.doesNotMatch(tool.description, /推送|拉取|云端一致/u);
  assert.match(tool.description, /不连接 Coolto 云/u);
});
