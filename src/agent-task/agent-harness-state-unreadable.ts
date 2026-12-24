/**
 * The account's Agent Harness state file exists but cannot be read (zero-filled after a
 * power cut, truncated, or encrypted with a system key that changed). The file is kept
 * on disk; the repository never initializes, so nothing can overwrite it. The message is
 * shown to the user as is and carries no local path.
 */
export class AgentHarnessStateUnreadableError extends Error {
  public constructor(public readonly reason: string) {
    super("后台任务的记录读不出来（文件损坏或系统密钥已变化），原文件已保留；其他功能不受影响");
    this.name = "AgentHarnessStateUnreadableError";
  }
}

export function isAgentHarnessStateUnreadable(
  error: unknown,
): error is AgentHarnessStateUnreadableError {
  return error instanceof AgentHarnessStateUnreadableError;
}
