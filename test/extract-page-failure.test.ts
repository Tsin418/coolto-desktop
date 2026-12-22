import assert from "node:assert/strict";
import test from "node:test";

import { createExtractPageTool } from "../src/tools/extract-page.js";

test("a page that cannot be read is an error for the Agent, not an empty success", async () => {
  for (const [thrown, shown] of [
    [new Error("浏览器未打开"), /浏览器未打开/u], ["x", /读取页面失败/u],
  ] as const) {
    const tool = createExtractPageTool({ readActivePage: async () => { throw thrown; } });
    await assert.rejects(tool.execute("call", {}), shown);
  }
});
