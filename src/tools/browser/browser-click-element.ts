import type { AgentTool } from "@earendil-works/pi-agent-core";
import { Type } from "@earendil-works/pi-ai";

import type { BrowserPageOperator } from "../../browser/types.js";
import { runWriteOperation, STOPPED_NOTE } from "./write-tool-helpers.js";

const parameters = Type.Object({
  fillId: Type.String({ minLength: 1, maxLength: 200 }),
});

function openedTabsNote(tabIds: string[]): string {
  return tabIds.length === 0 ? "" :
    `页面在后台打开了新标签页（tabId：${tabIds.join("、")}），当前标签页没有变化；` +
    "不要重复点击，需要查看时用 browser_select_tab 切换过去再观察。";
}

/**
 * B3: 点击元素。硬约束：提交/发送按钮拒绝执行。
 * 判定由主进程 evaluateClickTarget 完成（type + 文案正则）；
 * Agent 层禁止尝试绕过或用其他手段触发提交。
 */
export function createBrowserClickElementTool(
  operator: BrowserPageOperator,
): AgentTool<typeof parameters> {
  return {
    name: "browser_click_element",
    label: "点击元素",
    description:
      "点击页面元素（button、a、可点击 div 等）。硬约束：Agent 永远不得点击提交、投递、" +
      "申请、发送、submit、send、apply 等提交/发送类按钮，也不得点击立即沟通、打招呼、发简历、交换微信、" +
      "Connect、Message 等会联系对方的按钮——主进程会拒绝并返回 isError，这些由用户自己点。" +
      "申请表的“下一步”“继续”只有页面写明后面还有步骤才能点，否则也由用户自己点。" +
      "只是进入申请表的同站链接（如 Easy Apply）会按跳转打开，不触发点击。只替用户点认得出、点了也不会送出东西的：" +
      "选答案、打开下拉和日期、展开收起、切换页签、翻页筛选搜索、岗位卡片和普通链接、添加或编辑一段经历、保存草稿、取消和返回。" +
      "其余的（没有文字、认不出意思、说法和代码对不上）返回 left_to_user，由用户自己点：不要重试，照返回里说的告诉用户并接着做别的。需已授予写权限。",
    parameters,
    execute: async (_toolCallId, params) =>
      runWriteOperation(
        operator,
        () => operator.clickElement(params.fillId),
        ({ openedTabIds, openedUrl, stopped, left }) => ({
          content: [{
            type: "text", text: openedUrl
              ? `这是进入申请表的链接，已在当前标签页打开：${openedUrl}。请重新观察页面再填写。`
              : `已点击元素 ${params.fillId}。${stopped ? `${STOPPED_NOTE}。` : ""}${left ? `${left}。` : ""}${openedTabsNote(openedTabIds)}`,
          }],
          details: { fillId: params.fillId, openedTabIds, ...(openedUrl ? { openedUrl } : {}) },
        }),
      ),
  };
}
