/** How precise a date of an experience is; `present` is not the same as an empty end date. */
export type StartDateMode = "none" | "month" | "day";
export type EndDateMode = "none" | "present" | "month" | "day";

export function dateMode(value: string | null): { mode: StartDateMode; value: string } {
  if (!value) return { mode: "none", value: "" };
  return { mode: value.length === 7 ? "month" : "day", value };
}

export function dateValue(
  mode: StartDateMode | EndDateMode,
  value: string,
): string | null {
  if (mode === "none") return null;
  if (mode === "present") return "present";
  return value;
}
