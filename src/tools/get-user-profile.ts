import type { AgentTool } from "@earendil-works/pi-agent-core";
import { Type } from "@earendil-works/pi-ai";

import type { UserProfileReader } from "../api/types.js";

export function createGetUserProfileTool(
  profileReader: UserProfileReader,
): AgentTool {
  return {
    name: "get_user_profile",
    label: "读取求职资料",
    description:
      "读取用户自己填写的个人信息：姓名、联系方式、目标岗位与城市、求职类型、工作方式、期望薪资、到岗时间、证书、语言能力和简历写法。" +
      "填写网页表单、找岗位和生成简历前使用；没有的字段就是用户没填，不要猜。不含经历、岗位或简历；教育经历在经历库里。",
    parameters: Type.Object({}),
    execute: async (_toolCallId, _params, signal) => {
      const profile = await profileReader.getUserProfile(signal);
      return {
        content: [{ type: "text", text: JSON.stringify(profile) }],
        details: profile,
      };
    },
  };
}
