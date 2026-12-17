import assert from "node:assert/strict";
import test from "node:test";

import { createJdSaveApprovalDraft } from "../src/jd/approval-draft.js";
import { JdProposalStore } from "../src/jd/proposal-store.js";

test("JD save approval copy says the JD stays on this device", () => {
  const proposal = new JdProposalStore().create(
    "原始 JD 文本", "高级前端工程师", null, null, [],
    { kind: "pasted", url: null },
  );
  const { title, description } = createJdSaveApprovalDraft(proposal);
  assert.equal(title, "保存岗位描述");
  assert.equal(description, "接受后会保存到本机 JD 库（开源版不连接 Coolto 云）。");
  for (const text of [title, description]) {
    assert.doesNotMatch(text, /云端|上传|同步队列/u);
  }
});
