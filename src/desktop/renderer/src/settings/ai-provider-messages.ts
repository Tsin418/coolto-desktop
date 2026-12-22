/** Whether a message sends the user to the AI settings. All of them name the page the same way. */
export function pointsAtAiSettings(message: string | null | undefined): boolean {
  return Boolean(message?.includes("「设置 → AI 接口」"));
}
