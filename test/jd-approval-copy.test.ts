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
  assert.equal(description, "接受后保存到这台电脑上的求职仓库。");
  for (const text of [title, description]) {
    assert.doesNotMatch(text, /云|上传|同步/u);
  }
});
