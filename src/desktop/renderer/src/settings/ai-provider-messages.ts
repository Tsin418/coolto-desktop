/** Whether a message sends the user to the AI settings. All of them name the page the same way. */
export function pointsAtAiSettings(message: string | null | undefined): boolean {
  return Boolean(message?.includes("「设置 → AI 接口」"));
}

/** The host's sentences are written for a chat that failed. On the page that fixes it they say what to do here. */
const WHILE_CONNECTING: ReadonlyArray<readonly [start: RegExp, text: string]> = [
  [/^这个模型服务需要 API Key/u, "请粘贴 API Key。"],
  [/^模型服务不接受这个 API Key/u, "这个 Key 没有通过。请检查有没有复制完整、选的服务对不对；国内站和国际站的 Key 不通用。"],
  [/^模型服务的账户额度已用完/u, "Key 可以用，但额度已用完或欠费。请到服务商处充值后再连接，或换一个 Key。"],
  [/^模型服务找不到这个模型/u, "这个 Key 用不了这个模型。请换一个模型；有的服务要先在控制台开通，本机模型要先下载。"],
  [/^这个接口地址没有提供模型服务/u, "这个接口地址没有提供模型服务。请核对接口地址，多数服务的地址以 /v1 结尾。"],
  [/^这个模型不支持工具调用/u, "这个模型不支持工具调用，无法在 Coolto 中使用。请换一个模型。"],
  [/^模型服务不接受这次请求/u, "模型服务不接受这次请求。请核对接口地址和模型是否匹配，或换一个模型。"],
  [/^连接不上本机模型服务/u, "连接不上本机模型服务。请先启动它，并核对接口地址和端口。"],
  [/^连接不上模型服务/u, "连接不上这个服务。请检查网络或代理；海外服务需要能访问海外网络。"],
];

/** Why the user has to name a model. */
export function modelWanted(listed: number, reason: string | undefined): string {
  if (listed) return "请选一个模型，再点“连接”。";
  if (!reason) return "这个服务里还没有可以聊天的模型。请先在那边下载或开通一个，再点“连接”。";
  const missing = "没能读到这个服务的模型列表。请填写模型名，它写在服务商的文档里，再点“连接”。";
  // Many services have no list, and then the name is all that is missing.
  return reason.startsWith("这个接口地址没有提供模型服务") ? missing : `${missing}\n${connectingMessage(reason)}`;
}

/** The same reason in the words of the connection page; what the service said stays on its own line. */
export function connectingMessage(message: string): string {
  const [first = "", ...rest] = message.split("\n");
  return [WHILE_CONNECTING.find(([start]) => start.test(first))?.[1] ?? first, ...rest].join("\n");
}
