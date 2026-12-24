import type { AgentTool } from "@earendil-works/pi-agent-core";
import { Type } from "@earendil-works/pi-ai";

import type { ApprovalManager } from "../approvals/approval-manager.js";
import type { MailTrackerUpdateService } from "../desktop/main/mail-connections/mail-tracker-update-service.js";
import { createMailUpdateApprovalDraft } from "../inbox-signals/mail-update-approval.js";
import { MAIL_CHANGES } from "../inbox-signals/mail-update-types.js";
import { INTERVIEW_TYPES } from "../tracker/child-types.js";
import type { CapabilityAgentTool } from "./tool-capabilities.js";
import { chatTrackerCapability, toolResult } from "./tracker-chat-capability.js";

const SCOPE = "tracker.pasted_mail";
const text = (maxLength: number, description?: string) =>
  Type.String({ minLength: 1, maxLength, ...(description ? { description } : {}) });

const zoneFields = {
  timezone: Type.Optional(text(64, "IANA 时区；原文没有写明时不要填写")),
  timezoneQuote: Type.Optional(text(200, "写明时区的原文，逐字")),
};
const searchParameters = Type.Object({
  query: Type.Optional(text(200)),
  days: Type.Optional(Type.Integer({
    minimum: 1, maximum: 90, description: "回答“有什么安排”时填写：从今天起的天数，今天是 1；schedule 会列出这段时间的面试和提醒",
  })),
});
const updateParameters = Type.Object({
  applicationRef: Type.Optional(text(40, "已有的投递；和 newApplication 二选一")),
  newApplication: Type.Optional(Type.Object({
    companyName: text(200, "公司，逐字摘自原文或用户的话"),
    roleName: text(200, "岗位，逐字摘自原文或用户的话"),
  }, { description: "「投递与面试」里没有这条投递时填写，确认后先新建投递；没有写公司或岗位时先问用户" })),
  change: Type.Union(MAIL_CHANGES.map((value) => Type.Literal(value))),
  evidenceQuotes: Type.Array(text(1_000), {
    minItems: 1, maxItems: 5, description: "逐字摘自通知，或用户自己说的原话，能证明这次变化",
  }),
  interview: Type.Optional(Type.Object({
    interviewRef: Type.Optional(text(40, "改期、取消，或已保存的一场面完时必填")),
    interviewType: Type.Optional(Type.Union(INTERVIEW_TYPES.map((value) => Type.Literal(value)), {
      description: "assessment：笔试或测评；group：群面；ai：AI 面试",
    })),
    roundNumber: Type.Optional(Type.Integer({ minimum: 1, maximum: 100, description: "只在写明第几轮时填写，一面是 1" })),
    startsAt: Type.Optional(text(40, "开始时间，如 2026-12-28T14:00，不带时差")),
    timeQuote: Type.Optional(text(300, "写日期和时间的原文，逐字")),
    ...zoneFields,
    durationMinutes: Type.Optional(Type.Integer({ minimum: 1, maximum: 1_440 })),
    locationOrLink: Type.Optional(text(2_000, "逐字")),
    interviewer: Type.Optional(text(200, "逐字")),
  })),
  finishedInterviewRef: Type.Optional(text(40, "这次变化说明前一轮已经面完时填写那一轮，如“一面过了，二面周五”")),
  deadline: Type.Optional(Type.Object({
    title: text(100, "用户要做的事，简短，如“完成在线笔试”"),
    dueAt: text(40, "截止时间，如 2026-12-28T18:00；没写几点时只写日期"),
    timeQuote: text(300, "写截止时间的原文，逐字"),
    ...zoneFields,
  }, { description: "要在某个时间前完成的事（笔试、回复 offer、补材料）；宿主会据此准备一条提醒" })),
});

export function createMailTrackerTools(input: {
  updates: MailTrackerUpdateService; approvals: ApprovalManager;
}): CapabilityAgentTool[] {
  const search: AgentTool<typeof searchParameters> = {
    name: "search_tracked_applications",
    label: "查找投递记录",
    description:
      "查找「投递与面试」里的投递、面试和没完成的提醒；不带 query 时返回全部，公司名可能有简称或中英文两种写法。" +
      "用户问“这周有什么安排”时填 days，按 schedule 回答，不要遗漏。" +
      "namedInMail 表示用户的消息里出现了这家公司，roleInMail 表示出现了这个岗位。",
    parameters: searchParameters,
    execute: async (_id, value) => toolResult(await input.updates.search(value)),
  };
  const update: AgentTool<typeof updateParameters> = {
    name: "prepare_mail_tracker_update",
    label: "准备更新投递进度",
    description:
      "根据用户给出的通知（邮件、短信、微信消息），或用户自己说的进展（“字节约我周四下午三点一面”“某某没下文了”“一面过了”），" +
      "准备一次投递更新：状态变化，面试的新增、改期、取消或完成，以及截止提醒，合并在一张确认卡里。" +
      "change=interview_completed：一场面试已经结束；no_response：很久没有回音；deadline_only：状态不变，只有截止事项。" +
      "状态没有变化、只是补充情况时用 prepare_application_note。" +
      "宿主会逐字核对引用、时间、地点和面试官，用户接受前不写入。",
    parameters: updateParameters,
    executionMode: "sequential",
    execute: async (_id, value) => {
      const view = await input.updates.prepare(value);
      const approval = await input.approvals.request(createMailUpdateApprovalDraft(view), { proposalId: view.id });
      return toolResult({
        proposalId: view.id, approvalRequestId: approval.id, notes: view.notes,
        ...view.clashes.length > 0 ? { clashes: view.clashes } : {},
        instruction: "确认卡已显示，等待用户确认。不要声称已经更新。",
      });
    },
  };
  return [
    { ...search, capability: chatTrackerCapability(SCOPE, "read") } as CapabilityAgentTool,
    { ...update, capability: chatTrackerCapability(SCOPE, "reversible") } as CapabilityAgentTool,
  ];
}
