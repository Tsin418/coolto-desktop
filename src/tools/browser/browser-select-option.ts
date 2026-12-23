import type { AgentTool } from "@earendil-works/pi-agent-core";
import { Type } from "@earendil-works/pi-ai";

import type { BrowserPageOperator } from "../../browser/types.js";
import { describeWrite, runWriteOperation } from "./write-tool-helpers.js";

const parameters = Type.Object({
  fillId: Type.String({ minLength: 1, maxLength: 200 }),
  value: Type.String({
    minLength: 1,
    maxLength: 500,
    description:
      "要选中的选项文字，须与页面上的选项一致（忽略大小写和空格）。级联选择用「省/市/区」这样的路径；" +
      "日历用 YYYY-MM-DD 或 YYYY-MM。",
  }),
});

/**
 * B3: 选中一个选项：原生 <select>，以及页面自己画的下拉、可搜索下拉、级联选择和日历。
 */
export function createBrowserSelectOptionTool(
  operator: BrowserPageOperator,
): AgentTool<typeof parameters> {
  return {
    name: "browser_select_option",
    label: "选择下拉选项",
    description:
      "在下拉字段里选中一个选项。支持原生 <select>，也支持自定义下拉、可搜索下拉（学校、城市）、" +
      "级联选择和日历：会自动打开、搜索、滚动列表并点选，再回读字段确认。只会选文字相同的一项；" +
      "没有时返回可选项，请从中选意思相同的一项重试，没有对应项就留空并告诉用户。" +
      "多选字段每个选项调用一次。需已授予写权限。",
    parameters,
    execute: async (_toolCallId, params) =>
      runWriteOperation(
        operator,
        () => operator.selectOption(params.fillId, params.value),
        (outcome) => ({
          content: [
            {
              type: "text",
              text: `已在 select ${params.fillId} 选中「${params.value}」。${describeWrite(outcome)}`,
            },
          ],
          details: { fillId: params.fillId, value: params.value },
        }),
      ),
  };
}
