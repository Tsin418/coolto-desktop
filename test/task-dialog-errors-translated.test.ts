import assert from "node:assert/strict";
import test from "node:test";

import { setLocale, translate } from "../src/desktop/renderer/src/i18n/locale.js";

const { useTaskProposal } = await import("../src/desktop/renderer/src/" + "agent-tasks/use-task-proposal.js") as any;

// The dialogs look a message up as a whole, so one with a number or a name in it stayed Chinese.
test("in English, a task dialog says in English why it could not go on", async () => {
  setLocale("en-US");
  try {
    for (const reason of [
      "请填写 1 到 20 家公司的招聘页", "运行天数要在 1 到 90 天之间", "请先选一份简历",
      "「acme jobs」不像网站地址，请写成 careers.example.com 这样", "任务的结束时间已经过了，请重新选择",
    ]) {
      const state = useTaskProposal({}, () => undefined);
      await state.prepare(async () => {
        throw new Error(`Error invoking remote method 'agent-tasks:prepare-resume-job-loop': Error: ${reason}`);
      });
      const shown = translate(state.error.value);
      assert.doesNotMatch(shown, /\p{Script=Han}|remote method/u, `${reason} -> ${shown}`);
      assert.equal(state.stage.value, "configure");
    }
  } finally { setLocale("zh-CN"); }
});
