export function assertMailConnectionsBelongToAccount(
  mailConnectionIds: readonly string[],
  availableConnectionIds: ReadonlySet<string>,
): void {
  if (mailConnectionIds.some((id) => !availableConnectionIds.has(id))) {
    throw new Error("有的邮箱已断开，请重新选择");
  }
}
