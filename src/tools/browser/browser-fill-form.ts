import type { AgentTool } from "@earendil-works/pi-agent-core";
import { Type } from "@earendil-works/pi-ai";

import type { BrowserPageOperator, FieldWriteOutcome } from "../../browser/types.js";
import { describeWrite, preflightWriteAccess } from "./write-tool-helpers.js";

const parameters = Type.Object({
  fields: Type.Array(Type.Object({
    fillId: Type.String({ minLength: 1, maxLength: 200 }),
    value: Type.Optional(Type.String({ maxLength: 20_000, description: "文字、日期（YYYY-MM-DD 或 YYYY-MM）或下拉选项文字。" })),
    values: Type.Optional(Type.Array(Type.String({ minLength: 1, maxLength: 500 }), { maxItems: 20, description: "多选下拉的每一个选项。" })),
    checked: Type.Optional(Type.Boolean({ description: "勾选框、单选框、是/否按钮。" })),
  }), { minItems: 1, maxItems: 60 }),
});

type Item = { fillId: string; value?: string; values?: string[]; checked?: boolean };

/**
 * Fills many fields in one call. Each one goes through the same checks as the single tools; one
 * that fails is reported and the rest are still filled.
 */
export function createBrowserFillFormTool(operator: BrowserPageOperator): AgentTool<typeof parameters> {
  return {
    name: "browser_fill_form",
    label: "填写表单",
    description:
      "一次填写多个字段（文字、下拉、可搜索下拉、级联「省/市」、日期、单选、多选、是/否按钮），按数组顺序执行。" +
      "fillId 来自 browser_tag_elements。每项给 value、values（多选）或 checked 之一。" +
      "某项失败不影响其他项，返回每项结果：没填上的按原因改正后只重试那几项。" +
      "不能用它点提交、下一步、添加；文件用 browser_upload_file。需已授予写权限。",
    parameters,
    execute: async (_toolCallId, params, signal) => {
      preflightWriteAccess(operator);
      const lines: string[] = [];
      let filled = 0;
      for (const item of params.fields) {
        signal?.throwIfAborted();
        // Taking the access back, or a review that started, ends the whole call.
        preflightWriteAccess(operator);
        try {
          const notes = await fillOne(operator, item);
          filled += 1;
          lines.push(`${item.fillId}：已填。${notes}`);
        } catch (error) {
          lines.push(`${item.fillId}：没填上。${error instanceof Error ? error.message : String(error)}`);
        }
      }
      if (filled === 0) throw new Error(lines.join("\n"));
      return {
        content: [{ type: "text", text: `填上 ${filled}/${params.fields.length} 项：\n${lines.join("\n")}` }],
        details: { filled, total: params.fields.length },
      };
    },
  };
}

async function fillOne(operator: BrowserPageOperator, { fillId, value, values, checked }: Item): Promise<string> {
  const kind = await operator.fieldKind?.(fillId) ?? "text";
  if (kind === "missing") throw new Error("element_not_found：请重新调用 browser_tag_elements");
  if (kind === "file") throw new Error("文件字段请用 browser_upload_file");
  if (values?.length) {
    let notes = "";
    for (const option of values) notes = describeWrite(await operator.selectOption(fillId, option));
    return notes;
  }
  if (kind === "check") return describeWrite(await operator.setChecked(fillId, checked ?? true));
  if (kind === "button") {
    // Only an answer such as "是/否"; the click is judged like every other one.
    if (checked !== true) throw new Error("按钮字段请传 checked: true，选中要回答的那一个");
    await operator.clickElement(fillId);
    return "";
  }
  if (value === undefined) throw new Error("缺少 value");
  const outcome: FieldWriteOutcome | void = kind === "list"
    ? await operator.selectOption(fillId, value) : await operator.fillField(fillId, value);
  return describeWrite(outcome, value);
}
