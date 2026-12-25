import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { nextTick } from "vue";

import type {
  AgentTaskProposalView, DesktopApi, JobBoardView, JobRepositoryResume, MailConnectionView,
} from "../src/desktop/shared/types.js";
import { useMailScheduleLoopDialog } from
  "../src/desktop/renderer/src/agent-tasks/use-mail-schedule-loop-dialog.js";
import { useResumeJobLoopDialog } from
  "../src/desktop/renderer/src/agent-tasks/use-resume-job-loop-dialog.js";

type Sent = [string, Record<string, unknown>];

test("the job search dialog asks for companies, shows what will happen, then starts one task", async () => {
  const calls: Sent[] = [];
  let started = "";
  const state = useResumeJobLoopDialog({
    api: loopApi(calls), resume: resumeFixture(), started: (taskId) => { started = taskId; },
  });
  await state.review();
  assert.match(state.sources.error.value!, /请先加一家公司的招聘页/u);
  state.sources.address.value = "https://job-boards.greenhouse.io/acme";
  state.form.applicationDomains = "https://careers.acme.example/apply";
  await state.review();
  assert.equal(state.stage.value, "review");
  assert.deepEqual(calls, [["prepare-resume", {
    goal: "用《Backend Resume》找合适的岗位，填好申请等我提交", resumeId: "resume-1",
    sources: [{ provider: "greenhouse", sourceKey: "acme", company: "Acme" }],
    applicationDomains: ["careers.acme.example", "jobs.acme.example"], validDays: 7,
  }]], "the page itself says which company it is and where its jobs are applied for");
  await state.start();
  assert.equal(started, "task-created");
  assert.equal(calls.length, 2);
});

test("the inbox dialog keeps the browser and connected mailboxes apart", async () => {
  const calls: Sent[] = [];
  const connections: MailConnectionView[] = [{
    id: "gmail-1", provider: "gmail", accountEmail: "user@example.com",
    scopes: ["gmail.readonly"], connectedAt: new Date().toISOString(),
  }];
  const state = useMailScheduleLoopDialog({ api: loopApi(calls), connections, started: () => undefined });
  assert.deepEqual(state.form.mailConnectionIds, ["gmail-1"], "a working connection comes first");
  assert.equal(state.form.browserWebmail, false);
  state.form.received = false;
  await state.review();
  assert.match(state.error.value!, /请至少选择收件或发件/u);
  state.form.received = true;
  state.form.browserWebmail = true;
  await nextTick();
  state.form.sent = true;
  await state.review();
  assert.equal(state.stage.value, "review");
  assert.equal(calls[0]![0], "prepare-mail");
  state.edit();
  assert.equal(state.stage.value, "configure");
  state.form.browserWebmail = false;
  await nextTick();
  assert.equal(state.form.sent, false);
});

// The card in the chat got a chat of its own only when its chat was taken; a dialog took over the open one.
test("a dialog names neither a chat nor a moment: the main process decides both", async () => {
  const calls: Sent[] = [];
  const mail = useMailScheduleLoopDialog({ api: loopApi(calls), connections: [], started: () => undefined });
  await mail.review();
  const search = useResumeJobLoopDialog({ api: loopApi(calls), resume: resumeFixture(), started: () => undefined });
  search.sources.address.value = "https://job-boards.greenhouse.io/acme";
  await search.review();
  assert.equal(calls.length, 2);
  for (const [, sent] of calls) {
    assert.equal(typeof sent.validDays, "number");
    assert.equal("conversationId" in sent || "expiresAt" in sent, false);
  }
});

test("the two buttons that started a task are gone, and each place says what to do instead", async () => {
  const [resume, mail, artifact, focus, styles] = await Promise.all([
    source("components/JobRepositoryResumeDetail.vue"),
    source("components/MailConnectionsSettings.vue"),
    source("agent-tasks/AgentTaskArtifactDetail.vue"),
    source("agent-tasks/use-loop-dialog-focus.ts"),
    source("styles/ai-native-loops.css"),
  ]);
  assert.doesNotMatch(resume, /自动找岗|automate/u);
  assert.match(resume, /连续投递/u);
  assert.doesNotMatch(mail, /定期检查收件箱|MailScheduleLoopDialog/u);
  assert.match(mail, /授权码连接邮箱/u);
  assert.match(artifact, /evidenceQuotes/u, "results of the kinds that are gone can still be read");
  assert.match(artifact, /recommendations/u);
  assert.match(artifact, /sourceLabel/u);
  assert.match(focus, /stopPropagation/u);
  assert.match(focus, /previousFocus/u);
  assert.match(styles, /prefers-reduced-motion/u);
  assert.match(styles, /loop-dialog-actions/u);
  assert.doesNotMatch(styles, /from\s*\{[^}]*opacity:\s*0/su);
});

function loopApi(calls: Sent[]): DesktopApi {
  const prepare = (name: string) => async (value: Record<string, unknown>) => {
    calls.push([name, structuredClone(value)]); // As Electron does; a reactive array cannot be cloned.
    return { id: "proposal", input: { goal: value.goal } } as unknown as AgentTaskProposalView;
  };
  return { jobSearch: {
    board: async (): Promise<JobBoardView> => ({ provider: "greenhouse", sourceKey: "acme", company: "Acme",
      pageUrl: "https://job-boards.greenhouse.io/acme", open: 3, applyHosts: ["jobs.acme.example"] }),
  }, agentTasks: {
    prepareResumeJobLoop: prepare("prepare-resume"),
    prepareMailScheduleLoop: prepare("prepare-mail"),
    executeProposal: async (id: string) => {
      calls.push(["execute", { id }]);
      return { task: { id: "task-created" } };
    },
  } } as unknown as DesktopApi;
}

function resumeFixture(): JobRepositoryResume {
  return { resumeId: "resume-1", entry: { displayTitle: "Backend Resume" } } as unknown as JobRepositoryResume;
}

function source(relative: string): Promise<string> {
  return readFile(new URL(`../src/desktop/renderer/src/${relative}`, import.meta.url), "utf8");
}
