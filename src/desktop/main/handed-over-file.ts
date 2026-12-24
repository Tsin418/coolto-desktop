import type { AgentMessage } from "@earendil-works/pi-agent-core";

import { asksSomethingElse } from "./own-request.js";
import { didOtherWork } from "./user-draft-edit.js";

const GIVES_FILE = /(?:(?<!开)发|传|附|给|提供|这是).{0,12}(?:文件|附件|材料|作品|报告|模型|PPT)/iu;

/** "领域模型" and "匹配报告" are words of a resume or a request, not a file the user gave. */
export function handsOverFile(turn: readonly AgentMessage[], userText: string): boolean {
  return hasAttachment(turn) || /附件|^这是.*(?:文件|材料|作品|报告|PPT)/iu.test(userText) || GIVES_FILE.test(userText);
}

const hasAttachment = (turn: readonly AgentMessage[]): boolean =>
  JSON.stringify(turn[0] ?? "").includes("<attachment_notice>");

/**
 * The user gave a file for the resume and nothing came of it. "匹配报告里的缺口怎么补？" names a
 * report as well, but gives no file: its answer was replaced by a sentence about a missing file.
 */
export function handedOverFileUnused(turn: readonly AgentMessage[], userText: string): boolean {
  if (!hasAttachment(turn) && (asksSomethingElse(userText) || !GIVES_FILE.test(userText))) return false;
  return !didOtherWork(turn) && !storedInLibrary(turn);
}

/** The file went into the experience library, and the answer says so. */
function storedInLibrary(turn: readonly AgentMessage[]): boolean {
  return turn.some((message) => message.role === "toolResult" && !message.isError &&
    (message.toolName === "record_experience_material_chunk" || message.toolName === "prepare_experience_import"));
}
