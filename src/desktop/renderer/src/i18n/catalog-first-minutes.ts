/** The first minutes: local models, pasted settings, short requests and chat names. */
export const firstMinutesMessages: Record<string, string> = {
  "检测本机模型": "Find local models",
  "正在检测本机模型…": "Looking for local models…",
  "没找到正在运行的本机模型。先启动 Ollama，或在 LM Studio 里打开本地服务器（Developer 页的 Start Server），再检测一次。":
    "No local model is running. Start Ollama, or turn on the local server in LM Studio (Start Server on the Developer page), then look again.",
  "它在运行，但还没有可以聊天的模型。先下载或加载一个，再检测一次。":
    "It is running but has no model to chat with yet. Download or load one, then look again.",
  "连接 {model}": "Connect {model}",
  "全部 {count} 个": "All {count}",
  "点一个模型就连好，不用 Key。本机模型默认的上下文很短，请在它的设置里调到 64K 以上。":
    "Select a model to connect; no key is needed. Local models get a short context by default, so raise it to 64K or more in their settings.",
  "Key，或含地址和模型的整段配置": "A key, or a whole block of settings",
  "选择模型服务商": "Choose a model service",
  "自己填接口地址": "Enter an API address",
  "测试并保存": "Test and save",
  "这个服务没有给出模型列表。直接填模型名（写在服务商的文档里），再点“测试并保存”。":
    "This service gave no list of models. Enter the model name (see the provider's documentation), then select Test and save.",
  "连接模型，或点“先不连接，进去看看”后可用": "Available once you connect a model or choose “Look around without a model”",
  "完成或退出示例后可用": "Available after you finish or leave the example",
};
