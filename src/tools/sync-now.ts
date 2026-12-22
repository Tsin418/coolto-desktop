import type { AgentTool } from "@earendil-works/pi-agent-core";
import { Type } from "@earendil-works/pi-ai";

/** Result of one sync round, summarized for the agent transcript. */
export interface SyncNowResult {
  ok: boolean;
  message: string;
}

export function createSyncNowTool(
  syncNow: () => Promise<SyncNowResult>,
): AgentTool {
  return {
    name: "sync_now",
    label: "确认数据保存在本机",
    description:
      "说明经历、简历、JD、投递等数据保存在哪里：都在这台电脑上，开源版不连接 Coolto 云，没有需要同步的内容。" +
      "当用户询问数据是否已同步、是否已上传，或想在其他设备上使用时调用。" +
      "不要告诉用户数据已经上传或会出现在其他设备上。无需参数。",
    parameters: Type.Object({}),
    execute: async () => {
      const result = await syncNow();
      return {
        content: [
          {
            type: "text",
            text: result.message,
          },
        ],
        details: result,
      };
    },
  };
}
