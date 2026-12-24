import type { ConversationRunTerminal } from "@desktop/types";

/**
 * What "继续完成" sends. The model saw its last card only as waiting for the user: when that card
 * was accepted just before the app closed, it has to look first, or it offers the same step again.
 */
export function continueRequest(terminal: Pick<ConversationRunTerminal, "acceptedCard"> | null | undefined): string {
  return terminal?.acceptedCard
    ? "请继续完成刚才未完成的任务。上一张卡片我已经接受，但 Coolto 随后就关闭了：请先查一下那一步的内容是否已经保存，已经保存的不要再准备一次。如果缺少信息只问一个具体问题。"
    : "请继续完成刚才未完成的任务；从已保留的有效进度继续，如果缺少信息只问一个具体问题。";
}

/**
 * The buttons below a run that ended early. A task the user stopped runs on itself, with the
 * permissions it was given: a message in its chat would start other work and leave it paused.
 */
export function terminalActions(run: {
  lastRun(): Parameters<typeof continueRequest>[0];
  /** The user's last message got no answer at all. */
  unanswered(): boolean;
  resumeTask(): Promise<boolean>;
  /** That message was "继续排版", which only works with the request it carried. */
  polishing?(): boolean;
  retry(): Promise<void>;
  sendRequest(text: string): void;
}) {
  return {
    async continueLastRun(): Promise<void> {
      if (await run.resumeTask()) return;
      if (run.polishing?.()) await run.retry();
      else run.sendRequest(continueRequest(run.lastRun()));
    },
    async restartLastRun(): Promise<void> {
      if (await run.resumeTask()) return;
      if (run.unanswered()) await run.retry();
      else run.sendRequest("请重新开始刚才的任务，重新检查当前资料后执行；不要复用失败的中间状态。");
    },
  };
}
