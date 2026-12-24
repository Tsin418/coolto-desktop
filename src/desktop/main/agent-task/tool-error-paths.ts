import type { AfterToolCallContext, AfterToolCallResult } from "@earendil-works/pi-agent-core";

import { sanitizeRendererText } from "../ipc-error-sanitizer.js";

/**
 * A failed file operation names the whole path, and with it the user's name on this computer. The
 * text of a failed tool goes to the model service and into the saved chat, so only the file name stays.
 */
export function withoutPathsInError(
  { isError, result }: Pick<AfterToolCallContext, "isError" | "result">,
): AfterToolCallResult | undefined {
  if (!isError) return undefined;
  const content = result.content.map((part) => part.type === "text"
    ? { ...part, text: sanitizeRendererText(part.text) } : part);
  return content.some((part, index) => part.type === "text" && part.text !== (result.content[index] as { text: string }).text)
    ? { content } : undefined;
}
