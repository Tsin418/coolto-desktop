import type { AgentMessage } from "@earendil-works/pi-agent-core";

import { asksSomethingElse } from "./own-request.js";
import { didOtherWork } from "./user-draft-edit.js";

const GIVES_FILE = /(?:发|传|附|给|提供|这是).{0,12}(?:文件|附件|材料|作品|报告|模型|PPT)/iu;

/**
 * The user gave a file for the resume and nothing came of it. "匹配报告里的缺口怎么补？" names a
 * report as well, but gives no file: its answer was replaced by a sentence about a missing file.
 */
export function handedOverFileUnused(turn: readonly AgentMessage[], userText: string): boolean {
  const attached = JSON.stringify(turn[0] ?? "").includes("<attachment_notice>");
  if (!attached && (asksSomethingElse(userText) || !GIVES_FILE.test(userText))) return false;
  return !didOtherWork(turn) && !storedInLibrary(turn);
}

/** The file went into the experience library, and the answer says so. */
function storedInLibrary(turn: readonly AgentMessage[]): boolean {
  return turn.some((message) => message.role === "toolResult" && !message.isError &&
    message.toolName === "record_experience_material_chunk");
}
