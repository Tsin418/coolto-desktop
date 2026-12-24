export const runTerminalMessages: Record<string, string> = {
  "任务已取消": "Task cancelled",
  "等待你补充信息": "Waiting for your input",
  "任务未完成": "Task incomplete",
  "模型这次没有返回回答。可以重试，或在「设置 → AI 接口」里换一个模型。":
    "The model sent no answer this time. Try again, or choose another model in Settings → AI provider.",
  "最近一次任务未完成。": "The latest task was not completed.",
  "打开已保留草稿": "Open saved draft",
  "继续完成": "Continue",
  "等待补充材料": "Waiting for more details",
  "需要继续完善": "Needs more work",
  "等待内容确认": "Waiting for confirmation",
  "生成未完成": "Generation incomplete",
  "本次运行已停止": "This run was stopped",
  "任务已取消。": "Task cancelled.",
  "本次运行已停止。": "This run was stopped.",
  "本次运行已停止；最近一次有效草稿已保留。": "This run was stopped. Your latest valid draft was kept.",
  "任务已取消；最近一次有效草稿已保留。": "Task cancelled. Your latest valid draft was kept.",
  "任务正在等待你补充信息，请查看对话中的最后一个问题。":
    "This task is waiting for more information from you. See the last question in the chat.",
  "模型服务账户余额不足，本次任务未完成。充值后可以继续。":
    "Your model provider account is out of credit, so this task is not finished. Top it up to continue.",
  "任务因连续无有效进展而停止。": "The task stopped because it was no longer making progress.",
  "任务因连续无有效进展而停止；最近一次有效草稿已保留。":
    "The task stopped because it was no longer making progress. Your latest valid draft was kept.",
  "任务因网络或服务暂时不可用而中断，可以稍后继续。":
    "The task was interrupted because the network or service was unavailable. You can continue later.",
  "任务未完成，可以重试。": "This task is not finished. You can try again.",
  "填写个人信息": "Fill in personal information",
  "资料有变化": "Your data has changed",
  "用最新资料重新生成": "Write it again with the latest data",
  "生成简历还缺少个人信息：{fields}。填好后点“继续完成”。":
    "The resume still needs personal information: {fields}. Fill it in, then choose “Continue”.",
  "简历已达标，可以预览、保存和导出。": "The resume meets the standard. You can preview, save and export it.",
  "简历还没达标。请回答对话里的问题，或告诉助手没有更多材料。":
    "The resume is still below standard. Answer the question in the chat, or tell the assistant you have nothing more to add.",
  "简历还不能使用。请回答对话里的问题，或告诉助手没有更多材料。":
    "The resume cannot be used yet. Answer the question in the chat, or tell the assistant you have nothing more to add.",
  "简历可以使用": "The resume is ready to use",
  "想再完善，可以继续告诉助手。": "To improve it further, just tell the assistant.",
  "简历还没达标。可以继续补充，也可以在预览上方确认原因后直接保存或导出。":
    "The resume is still below standard. Add more, or save or export it above the preview after confirming the reasons.",
  "已停止追问，草稿已保留。": "No more questions. Your draft was kept.",
  "已停止追问，草稿已保留。它没有达标，但可以在预览上方确认原因后保存或导出。":
    "No more questions. Your draft was kept. It is below standard, but you can save or export it above the preview after confirming the reasons.",
  "本次简历处理未完成，已保留最近一次有效草稿。": "The resume was not finished. Your latest valid draft was kept.",
  // Kept in conversations saved by earlier versions.
  "当前简历已达到交付门槛，可以预览、保存和导出。": "The resume meets the standard. You can preview, save and export it.",
  "当前简历还未达到交付门槛，请补充事实或选择停止。":
    "The resume is still below standard. Add facts, or choose to stop.",
  "已停止追问并保留当前草稿。": "No more questions. Your draft was kept.",
  "已保留最近一次有效草稿。": "Your latest valid draft was kept.",
  "检测到模型输出停滞或重复，本次生成未完成，请重试。":
    "The model stalled or kept repeating itself, so this generation did not finish. Try again.",
  "检测到模型输出停滞或重复（可见内容连续循环），本次生成未完成，请重试。":
    "The model kept repeating the same text, so this generation did not finish. Try again.",
  "检测到模型输出停滞或重复（可见说明超过 8000 字），本次生成未完成，请重试。":
    "The model's explanation ran past 8,000 characters, so this generation did not finish. Try again.",
  "检测到助手连续重复做同一步且没有完成任务，本次生成未完成。":
    "The assistant kept calling the same tool without completing the task, so this generation did not finish.",
  "模型连接暂时中断，自动重试后仍未恢复。请检查网络，并在「设置 → AI 接口」核对接口地址，然后重试。":
    "The connection to the model was interrupted and did not recover after an automatic retry. Check your network and the endpoint URL in Settings → AI provider, then try again.",
  "连续操作返回了相同结果，自动处理已停止；本次任务未完成。如果总是这样，请在「设置 → AI 接口」换一个模型。":
    "Repeated steps returned the same result, so automatic processing stopped. This task is not finished. If this keeps happening, choose another model in Settings → AI provider.",
  "连续操作没有产生新的正式内容或版面进展，自动处理已停止；本次任务未完成。":
    "Repeated steps added no new content or layout progress, so automatic processing stopped. This task is not finished.",
  "连续工具调用失败，自动处理已停止；本次任务未完成。如果总是这样，请在「设置 → AI 接口」换一个模型。":
    "Several tool calls in a row failed, so automatic processing stopped. This task is not finished. If this keeps happening, choose another model in Settings → AI provider.",
  "自动处理已达到轮次上限；本次任务未完成。":
    "Automatic processing reached its step limit. This task is not finished.",
  "模型执行被中断，自动处理无法继续；本次任务未完成。":
    "The model was interrupted and automatic processing could not continue. This task is not finished.",
};
