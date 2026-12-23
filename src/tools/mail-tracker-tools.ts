import type { AgentTool } from "@earendil-works/pi-agent-core";
import { Type } from "@earendil-works/pi-ai";

import type { ToolCapabilityMetadataV1 } from "../agent-task/tool-capability-types.js";
import type { ApprovalManager } from "../approvals/approval-manager.js";
import type { MailTrackerUpdateService } from "../desktop/main/mail-connections/mail-tracker-update-service.js";
import { createMailUpdateApprovalDraft } from "../inbox-signals/mail-update-approval.js";
import { MAIL_CHANGES } from "../inbox-signals/mail-update-types.js";
import type { CapabilityAgentTool } from "./tool-capabilities.js";

/** No task can be granted this scope: these tools serve a mail the user hands over in a chat. */
const SCOPE = "tracker.pasted_mail";
const text = (maxLength: number, description?: string) =>
  Type.String({ minLength: 1, maxLength, ...(description ? { description } : {}) });

const zoneFields = {
  timezone: Type.Optional(text(64, "IANA 时区；邮件没有写明时不要填写")),
  timezoneQuote: Type.Optional(text(200, "写明时区的原文，逐字")),
};
const searchParameters = Type.Object({ query: Type.Optional(text(200)) });
const updateParameters = Type.Object({
  applicationRef: text(40),
  change: Type.Union(MAIL_CHANGES.map((value) => Type.Literal(value))),
  evidenceQuotes: Type.Array(text(1_000), { minItems: 1, maxItems: 5, description: "逐字摘自邮件，能证明这次变化" }),
  interview: Type.Optional(Type.Object({
    interviewRef: Type.Optional(text(40, "改期或取消时必填")),
    interviewType: Type.Optional(Type.Union([
      Type.Literal("phone"), Type.Literal("video"), Type.Literal("onsite"),
      Type.Literal("hr"), Type.Literal("technical"), Type.Literal("case"), Type.Literal("other"),
    ])),
    roundNumber: Type.Optional(Type.Integer({ minimum: 1, maximum: 100, description: "只在邮件写明第几轮时填写" })),
    startsAt: Type.Optional(text(40, "面试开始时间，如 2026-12-28T14:00，不带时差")),
    timeQuote: Type.Optional(text(300, "邮件里写日期和时间的原文，逐字")),
    ...zoneFields,
    durationMinutes: Type.Optional(Type.Integer({ minimum: 1, maximum: 1_440 })),
    locationOrLink: Type.Optional(text(2_000, "逐字")),
    interviewer: Type.Optional(text(200, "逐字")),
  })),
  deadline: Type.Optional(Type.Object({
    title: text(100, "用户要做的事，简短，如“完成在线笔试”"),
    dueAt: text(40, "截止时间，如 2026-12-28T18:00；邮件没写几点时只写日期"),
    timeQuote: text(300, "邮件里写截止时间的原文，逐字"),
    ...zoneFields,
  }, { description: "邮件要求在某个时间前完成的事（笔试、回复 offer、补材料）；宿主会据此准备一条提醒" })),
});

export function createMailTrackerTools(input: {
  updates: MailTrackerUpdateService; approvals: ApprovalManager;
}): CapabilityAgentTool[] {
  const search: AgentTool<typeof searchParameters> = {
    name: "search_tracked_applications",
    label: "查找投递记录",
    description:
      "用户给出求职邮件时，查找投递追踪里对应的投递及其面试。namedInMail 表示邮件里出现了这家公司，roleInMail 表示出现了这个岗位。" +
      "不带 query 时返回全部；公司名可能有中英文两种写法。",
    parameters: searchParameters,
    execute: async (_id, value) => result(await input.updates.search(value.query ? { query: value.query } : {})),
  };
  const update: AgentTool<typeof updateParameters> = {
    name: "prepare_mail_tracker_update",
    label: "准备根据邮件更新投递",
    description:
      "根据用户给出的一封邮件准备一次投递更新：状态变化，面试的新增、改期或取消，以及截止提醒，合并在一张确认卡里。" +
      "change=deadline_only 表示状态不变，只有截止事项。" +
      "宿主会逐字核对引用、时间、地点和面试官，用户接受前不写入。",
    parameters: updateParameters,
    executionMode: "sequential",
    execute: async (_id, value) => {
      const view = await input.updates.prepare(value);
      const approval = await input.approvals.request(createMailUpdateApprovalDraft(view), { proposalId: view.id });
      return result({
        proposalId: view.id, approvalRequestId: approval.id, notes: view.notes,
        instruction: "确认卡已显示，等待用户确认。不要声称已经更新。",
      });
    },
  };
  return [
    { ...search, capability: capability("read") } as CapabilityAgentTool,
    { ...update, capability: capability("reversible") } as CapabilityAgentTool,
  ];
}

function capability(sideEffect: "read" | "reversible"): ToolCapabilityMetadataV1 {
  return {
    sideEffect, risk: sideEffect === "read" ? "R0" : "R1", requiredScopes: [SCOPE],
    concurrency: "sequential", idempotency: sideEffect === "read" ? "none" : "request_key",
    evidence: "none", requiresFreshObservation: false, unattendedAllowed: false,
  };
}

function result<T>(details: T) {
  return { content: [{ type: "text" as const, text: JSON.stringify(details) }], details };
}
