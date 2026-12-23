/** The AI settings page and its connection test. */
export const aiProviderMessages: Record<string, string> = {
  "填写你自己的 OpenAI 兼容接口。设置只保存在这台电脑，请求直接发给你填的地址。":
    "Use your own OpenAI-compatible endpoint. The settings stay on this computer, and requests go straight to the address you enter.",
  "模型服务": "Model service",
  "其他服务（自己填写地址）": "Other (enter the address yourself)",
  "例如 deepseek-flash": "For example deepseek-flash",
  "本机已下载的模型名": "Name of a model you have downloaded",
  "按服务商文档里的写法填写": "Exactly as written in the provider's documentation",
  "本机服务一般不需要，可留空": "Usually not needed for a local service",
  "这个地址没有加密。API Key 和对话内容会以明文经过网络，途中的人可以看到。请改用 https:// 开头的地址。":
    "This address is not encrypted. Your API key and chats would cross the network in plain text, where others can read them. Use an address that starts with https://.",
  "API Key 是模型服务商发给你的一串密码，Coolto 凭它使用模型。在服务商网站注册后就能创建，用多少由服务商向你收费。":
    "An API key is a password from the model provider that lets Coolto use the model. Sign up on the provider's website to create one. The provider charges you for what you use.",
  "去服务商网站创建": "Create one on the provider's website",
  "上下文长度（可选）": "Context length (optional)",
  "例如 128000 或 128k": "For example 128000 or 128k",
  "Ollama、LM Studio 默认只给模型很短的上下文，放不下 Coolto 的说明和工具。请先在那边调到 64K 以上，再在这里填同样的数。":
    "Ollama and LM Studio often give a model a very short context by default, too short for Coolto's instructions and tools. Raise it to at least 64K there first, then enter the same number here.",
  "一般留空即可。模型一次能处理多少 token，低于 64K 时长对话和生成简历容易中断。":
    "Usually left empty. This is how many tokens the model can handle at once. Below 64K, long chats and resume generation are likely to be cut off.",
  "兼容 OpenAI Chat Completions。Key 只保存在本机系统凭据库，界面读不到明文。":
    "Works with OpenAI Chat Completions. The key is kept in this computer's credential store, and the window never sees it in plain text.",
  "测试连接": "Test connection",
  "正在测试…": "Testing…",
  "连接成功，模型可以使用。": "Connected. The model is ready to use.",
  "能连接，但模型没有按要求调用工具，导入岗位、生成简历等操作可能无法完成。建议换一个支持工具调用的模型。":
    "Connected, but the model did not call the tool it was asked to call. Importing jobs, generating resumes and similar work may fail. Choose a model that supports tool calling.",
  "模型服务一直没有回应。本机模型第一次加载较慢，可以稍后再试。":
    "The model service did not answer. A local model is slow to load the first time, so you can try again in a moment.",
  "请填写接口地址，它写在模型服务商的文档里": "Enter the API address. You find it in the provider's documentation.",
  "请填写模型名，它写在模型服务商的文档里": "Enter a model name. You find it in the provider's documentation.",
  "上下文长度无效，请填写 token 数，例如 128000": "The context length is not valid. Enter a number of tokens, for example 128000.",
};
