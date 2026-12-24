import assert from "node:assert/strict";
import test from "node:test";

import { createJdSaveApprovalDraft } from "../src/jd/approval-draft.js";
import { createJdSaveExecutor } from "../src/jd/jd-save-executor.js";
import { JdProposalStore } from "../src/jd/proposal-store.js";
import type { JdRecord } from "../src/api/types.js";
import { projectConversationMessages } from "../src/desktop/main/conversation-presentation.js";
import { buildJdContinuationPrompt } from "../src/desktop/main/jd-continuation.js";
import { jdSourceLabel } from "../src/desktop/renderer/src/job-assets/jd-source-label.js";

// A computed specifier keeps the renderer module, which has its own tsconfig, out of this one.
const labelsModule = "../src/desktop/renderer/src/job-assets/job-repository-labels.js";
const { assetSyncLabel } = await import(labelsModule) as {
  assetSyncLabel(status: "pending" | "clean" | "conflict" | "failed"): string;
};

// The open-source build never syncs, so a locally saved job stays "pending" for good.
test("a saved job is never described as waiting to sync", async () => {
  const store = new JdProposalStore();
  const proposal = store.create("岗位原文", "前端工程师", null, null, []);
  const executor = createJdSaveExecutor({
    createJd: async () => ({ id: "jd-1", title: "前端工程师", requirements: [] }) as unknown as JdRecord,
  }, store);
  const result = await executor.execute({
    payload: { ...proposal, proposalId: proposal.id, idempotencyKey: "k" },
  } as never);
  const texts = [
    result.summary, assetSyncLabel("pending"), buildJdContinuationPrompt([{ jdId: "jd-1", title: "前端工程师" }]),
  ];
  for (const text of texts) assert.doesNotMatch(text, /等待同步|同步队列/u, text);
  assert.match(result.summary, /前端工程师.*本机/u);
});

test("the host's follow-up after saving a job stays out of the conversation", () => {
  const content = buildJdContinuationPrompt([{ jdId: "jd-1", title: "前端工程师" }]);
  assert.deepEqual(projectConversationMessages([{ role: "user", content, timestamp: 1 }] as never), []);
});

test("a job whose write failed is not labelled as synced", () => {
  assert.equal(assetSyncLabel("failed"), "写入失败");
  assert.equal(assetSyncLabel("conflict"), "版本冲突");
  assert.equal(assetSyncLabel("clean"), "已保存");
});

test("a job read from a public link is not labelled as an imported file", () => {
  const source = (url: string | null) => {
    const proposal = new JdProposalStore().create("岗位原文", "前端工程师", null, null, [],
      { kind: "imported", url });
    return createJdSaveApprovalDraft(proposal).preview.summary
      ?.find((field) => field.label === "来源")?.value;
  };
  assert.equal(source("https://jobs.example/1"), "网页链接");
  assert.equal(source(null), "文件导入");
});

test("the job card and the job detail name a link like the approval card does", () => {
  assert.equal(jdSourceLabel("imported", "https://jobs.example/1"), "网页链接");
  assert.equal(jdSourceLabel("imported", null), "文件导入");
  assert.equal(jdSourceLabel("manual", "https://jobs.example/1"), "手动录入");
});
