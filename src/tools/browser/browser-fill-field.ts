import type { AgentTool } from "@earendil-works/pi-agent-core";
import { Type } from "@earendil-works/pi-ai";

import type { BrowserPageOperator } from "../../browser/types.js";
import { describeWrite, runWriteOperation } from "./write-tool-helpers.js";

const parameters = Type.Object({
  fillId: Type.String({
    minLength: 1,
    maxLength: 200,
    description: "由 browser_tag_elements 返回的元素 fillId。",
  }),
  value: Type.String({
    maxLength: 20_000,
    description:
      "要写入的文本值，会替换原有内容。日期用 YYYY-MM-DD 或 YYYY-MM；" +
      "资料里没有写到日时不要自己补日。",
  }),
});

/**
 * B3: 向 input/textarea 字段写入文本。密码字段与 file 字段拒绝写入。
 * 未授予写权限、元素不存在/不可写、类型不匹配时返回 isError。
 */
export function createBrowserFillFieldTool(
  operator: BrowserPageOperator,
): AgentTool<typeof parameters> {
  return {
    name: "browser_fill_field",
    label: "填写文本字段",
    description:
      "向 input（非 password/file）、textarea 或 contenteditable 富文本区（如 Gmail/" +
      "QQ/163 邮件正文）写入文本。fillId 由 browser_tag_elements 返回。写入后会回读页面：" +
      "返回里提示显示内容不同或页面报错时要处理，不能当作已填好。日期字段会自动在页面日历里选中。" +
      "可搜索下拉（role=combobox）请用 browser_select_option，只打字不算选中。" +
      "密码字段与文件字段禁止使用本工具（文件用 browser_upload_file）。需已授予写权限。",
    parameters,
    execute: async (_toolCallId, params) =>
      runWriteOperation(
        operator,
        () => operator.fillField(params.fillId, params.value),
        (outcome) => ({
          content: [
            {
              type: "text",
              text: `已在字段 ${params.fillId} 写入文本（长度 ${params.value.length}）。` +
                describeWrite(outcome, params.value),
            },
          ],
          details: { fillId: params.fillId, length: params.value.length },
        }),
      ),
  };
}
