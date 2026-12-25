import type { AgentTool } from "@earendil-works/pi-agent-core";
import { Type } from "@earendil-works/pi-ai";

import type { BrowserPageOperator, FieldWriteOutcome } from "../../browser/types.js";
import { describeWrite, preflightWriteAccess, STOPPED_NOTE } from "./write-tool-helpers.js";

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
          const { label, notes } = await fillOne(operator, item);
          filled += 1;
          lines.push(`${item.fillId}${label ? `「${label.replace(/\s+/gu, " ").slice(0, 40)}」` : ""}：已填。${notes}`);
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

interface Filled { label: string; notes: string }

async function fillOne(operator: BrowserPageOperator, { fillId, value, values, checked }: Item): Promise<Filled> {
  const kind = await operator.fieldKind?.(fillId) ?? "text";
  if (kind === "missing") throw new Error("element_not_found：请重新调用 browser_tag_elements");
  if (kind === "file") throw new Error("文件字段请用 browser_upload_file");
  if (kind === "action") {
    throw new Error("这是按钮或链接，不是要回答的字段，没有点。它会打开列表时用 browser_select_option，" +
      "只是展开或添加时用 browser_click_element");
  }
  if (kind === "check" || kind === "button" || kind === "picked") {
    // Which one is right is never guessed: "否" given to the box "是" must not tick it.
    if (checked === undefined || (kind !== "check" && !checked)) {
      throw new Error("勾选框、单选和是/否按钮只能传 checked；请对要选的那一项传 checked: true");
    }
    if (kind === "check") return outcomeOf(await operator.setChecked(fillId, checked));
    // A second press would take the answer back.
    if (kind === "picked") return { label: "", notes: "页面上本来就选中了它，没有再点。" };
    // The click is judged like every other one.
    const { stopped, left } = await operator.clickElement(fillId);
    return { label: "", notes: `${stopped ? `${STOPPED_NOTE}。` : ""}${left ? `${left}。` : ""}` };
  }
  if (values?.length) {
    if (kind !== "list") throw new Error("values 只用于多选下拉；这个字段请传 value");
    return chooseAll(operator, fillId, values);
  }
  if (value === undefined) throw new Error("缺少 value");
  return outcomeOf(kind === "list"
    ? await operator.selectOption(fillId, value) : await operator.fillField(fillId, value), value);
}

async function chooseAll(operator: BrowserPageOperator, fillId: string, values: readonly string[]): Promise<Filled> {
  let last: Filled = { label: "", notes: "" };
  const chosen: string[] = [];
  for (const option of values) {
    try { last = outcomeOf(await operator.selectOption(fillId, option)); } catch (error) {
      if (chosen.length === 0) throw error;
      const reason = error instanceof Error ? error.message : String(error);
      throw new Error(`已选上 ${chosen.join("、")}，从「${option}」起没有选上，不要重复选已选的。${reason}`);
    }
    chosen.push(option);
  }
  return last;
}

function outcomeOf(outcome: FieldWriteOutcome | void, wanted?: string): Filled {
  return { label: outcome?.label ?? "", notes: describeWrite(outcome, wanted) };
}
