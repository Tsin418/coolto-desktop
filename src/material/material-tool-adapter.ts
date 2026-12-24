import type { AgentTool } from "@earendil-works/pi-agent-core";
import { Type } from "@earendil-works/pi-ai";

import type { HarnessToolResultV1, ToolCapabilityMetadataV1 } from "../agent-task/tool-capability-types.js";
import type { MaterialHostPort, MaterialPrepareRelationInput } from "./material-host-contract.js";
import type { MaterialSearchOptions, MaterialView } from "./material-view.js";

export type MaterialCapabilityAgentTool = AgentTool & { capability: ToolCapabilityMetadataV1 };

type ToolExecutor = (id: string, params: unknown) => Promise<unknown>;
interface IdParams { materialId: string; }

const listParameters = Type.Object({
  query: Type.Optional(Type.String({ maxLength: 200 })),
  status: Type.Optional(Type.String({ maxLength: 40 })),
  limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 100 })),
});
const idParameters = Type.Object({ materialId: Type.String({ minLength: 1, maxLength: 160 }) });
const relationParameters = Type.Object({
  materialId: Type.String({ minLength: 1, maxLength: 160 }),
  classification: Type.Union([Type.Literal("unclassified"), Type.Literal("classified")]),
  experienceReferences: Type.Array(Type.Object({
    experienceId: Type.String({ minLength: 1, maxLength: 160 }),
    citations: Type.Array(Type.Record(Type.String(), Type.Unknown()), { minItems: 1, maxItems: 200 }),
  }), { maxItems: 200 }),
});

export function createMaterialToolAdapter(host: MaterialHostPort): MaterialCapabilityAgentTool[] {
  return [
    readTool("list_materials", "列出本地材料", "查询本机材料目录；不会把原始文件或完整 OCR 文本发送给 Agent。", listParameters, async (_id, params) => ({
      materials: (await host.materialTools.list(params as MaterialSearchOptions)).map(agentSafeView),
    })),
    readTool("get_material", "读取材料摘要", "读取一个本地材料的脱敏摘要、处理状态和引用计数。", idParameters, async (_id, params) => ({
      material: agentSafeView(await host.materialTools.get((params as IdParams).materialId)),
    })),
    atomicTool("prepare_material_relation", "准备材料经历关系", "为用户确认准备材料到多个 Experience 的引用提案；不会直接写入经历或 Outbox。", relationParameters, async (_id, params) => ({
      proposal: await host.materialTools.prepareRelation(params as MaterialPrepareRelationInput),
    })),
    atomicTool("prepare_material_delete", "预览材料删除影响", "展示受影响的 Experience 引用；不会删除材料或修改已发布资产。", idParameters, async (_id, params) => ({
      impact: await host.materialTools.prepareDelete((params as IdParams).materialId),
    })),
    ocrConfirmationTool(host),
  ];
}

/**
 * Confirming low-confidence OCR turns it into usable evidence, so only the user does it, in the
 * library's review panel. The Agent never sees the OCR text and cannot vouch for or rewrite it.
 */
function ocrConfirmationTool(host: MaterialHostPort): MaterialCapabilityAgentTool {
  const base = atomicTool(
    "confirm_material_ocr", "确认材料 OCR",
    "查询一份材料的 OCR 是否在等用户确认，并返回应转告用户的操作。只有用户能在材料库中确认或修正 OCR 文本；本工具不会代为确认，也不会改动材料。",
    idParameters, async () => undefined,
  );
  return {
    ...base,
    execute: async (_toolCallId, params) => {
      const { materialId } = params as IdParams;
      const view = await host.materialTools.get(materialId);
      if (!view) throw new Error(`Material ${materialId} 不存在`);
      const waiting = view.needsUserConfirmation && view.status !== "expired";
      const result: HarnessToolResultV1<{ material: MaterialView | undefined }> = {
        status: waiting ? "needs_user" : "blocked",
        data: { material: agentSafeView(view) },
        receiptId: null,
        errorCode: waiting ? "user_confirmation_required" : "ocr_confirmation_not_available",
        message: waiting
          ? "尚未确认。请用户打开“材料库”，核对这份材料的识别文本，必要时修正，再点“确认 OCR 结果”"
          : view.status === "expired"
            ? "OCR 已过期，请用户在“材料库”中重新运行本地 OCR"
            : "这份材料当前不需要确认 OCR",
      };
      return { content: [{ type: "text", text: JSON.stringify(result) }], details: result };
    },
  };
}
/** The model gets what a material is, never what it says: a certificate or a transcript stays here. */
function agentSafeView(view: MaterialView | undefined): MaterialView | undefined {
  if (!view) return undefined;
  const { text: _text, ...summary } = view;
  return { ...summary, previewText: null, previewTruncated: false };
}

function readTool<T extends object>(
  name: string,
  label: string,
  description: string,
  parameters: T,
  execute: ToolExecutor,
): MaterialCapabilityAgentTool {
  return tool(name, label, description, parameters, execute, "read", "R0", "parallel", "none", false);
}

function atomicTool<T extends object>(
  name: string,
  label: string,
  description: string,
  parameters: T,
  execute: ToolExecutor,
): MaterialCapabilityAgentTool {
  return tool(name, label, description, parameters, execute, "reversible", "R1", "sequential", "request_key", true);
}

function tool<T extends object>(
  name: string,
  label: string,
  description: string,
  parameters: T,
  execute: ToolExecutor,
  sideEffect: ToolCapabilityMetadataV1["sideEffect"],
  risk: ToolCapabilityMetadataV1["risk"],
  concurrency: ToolCapabilityMetadataV1["concurrency"],
  idempotency: ToolCapabilityMetadataV1["idempotency"],
  requiresFreshObservation: boolean,
): MaterialCapabilityAgentTool {
  return {
    name, label, description, parameters,
    execute: async (toolCallId, params) => {
      const data = await execute(toolCallId, params);
      const result = { status: "succeeded" as const, data, receiptId: null, errorCode: null, message: `${label}已完成` };
      return { content: [{ type: "text", text: JSON.stringify(result) }], details: result };
    },
    capability: {
      sideEffect, risk, requiredScopes: ["material:local"], concurrency,
      idempotency, evidence: "action_receipt", requiresFreshObservation,
      unattendedAllowed: false,
    },
  } as MaterialCapabilityAgentTool;
}
