// "接受并执行" did not say what pressing it does.
import assert from "node:assert/strict";
import test from "node:test";

// Renderer module; the variable keeps it out of the Node program of the type check.
const labels = "../src/desktop/renderer/src/components/approval-accept-label.js";
const { approvalAcceptLabel } = (await import(labels)) as {
  approvalAcceptLabel(request: { actionType: string; risk: string; preview: unknown }): string;
};

test("the button of a card says what pressing it does", () => {
  const label = (actionType: string, risk = "write", preview: unknown = { summary: [] }) =>
    approvalAcceptLabel({ actionType, risk, preview });
  assert.deepEqual([
    label("experience.import"), label("browser.write_access"), label("browser.resume_upload"), label("agent_task.provision"),
    label("answer_vault.remove"), label("preference.change", "destructive", { preference: { action: "delete" } }),
    label("browser.submission_confirm", "external"), label("browser.submission_confirm"), label("something.new"),
  ], ["保存", "允许填写", "放进网页", "开始", "删除", "删除", "我自己去提交", "记为已投递", "确认"]);
});
