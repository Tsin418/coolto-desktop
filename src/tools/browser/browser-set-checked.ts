import type { AgentTool } from "@earendil-works/pi-agent-core";
import { Type } from "@earendil-works/pi-ai";

import type { BrowserPageOperator } from "../../browser/types.js";
import { describeWrite, runWriteOperation } from "./write-tool-helpers.js";

const parameters = Type.Object({
  fillId: Type.String({ minLength: 1, maxLength: 200 }),
  checked: Type.Boolean({
    description: "true 勾选，false 取消勾选。radio 请传 true 来选中。",
  }),
});

/**
 * B3: 勾选/取消 checkbox、radio 和开关，点击后核对页面状态。
 */
export function createBrowserSetCheckedTool(
  operator: BrowserPageOperator,
): AgentTool<typeof parameters> {
  return {
    name: "browser_set_checked",
    label: "勾选/取消勾选",
    description:
      "勾选或取消 checkbox、选中 radio、打开或关闭开关（role=checkbox/radio/switch）。" +
      "会核对页面确实改变。是/否这类普通按钮用 browser_click_element。" +
      "需已授予写权限。",
    parameters,
    execute: async (_toolCallId, params) =>
      runWriteOperation(
        operator,
        () => operator.setChecked(params.fillId, params.checked),
        (outcome) => ({
          content: [
            {
              type: "text",
              text: `已${params.checked ? "勾选" : "取消勾选"}元素 ${params.fillId}。${describeWrite(outcome)}`,
            },
          ],
          details: { fillId: params.fillId, checked: params.checked },
        }),
      ),
  };
}
