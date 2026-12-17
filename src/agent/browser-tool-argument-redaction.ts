/**
 * Browser tool calls carry what the Agent typed, selected, searched or
 * navigated to (salary, visa status, EEO answers, contact details). Before a
 * transcript is persisted only opaque identifiers and flags survive; every
 * other argument, including ones added to browser tools later, is redacted.
 */
const KEPT_BROWSER_ARGUMENTS = new Set([
  "fillId", "sourceFillId", "targetFillId", "tabId", "fileId",
  "kind", "role", "limit", "timeoutMs", "includeScreenshot", "modifiers",
]);

export const REDACTED_BROWSER_ARGUMENT = "[redacted before persistence]";

export function redactBrowserToolArguments(
  value: Record<string, unknown>,
): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [
    key,
    KEPT_BROWSER_ARGUMENTS.has(key) && isPlainIdentifier(item)
      ? structuredClone(item)
      : REDACTED_BROWSER_ARGUMENT,
  ]));
}

function isPlainIdentifier(value: unknown): boolean {
  if (typeof value === "string") return value.length <= 200;
  if (typeof value === "number" || typeof value === "boolean") return true;
  return Array.isArray(value) &&
    value.every((item) => typeof item === "string" && item.length <= 40);
}
