/** The AI settings page and its connection test. */
export const aiProviderMessages: Record<string, string> = {
  "模型服务": "Model service",
  "其他服务（自己填写地址）": "Other (enter the address yourself)",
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
  "兼容 OpenAI Chat Completions。Key 加密保存在这台电脑，密钥由操作系统保护，界面读不到明文。":
    "Works with OpenAI Chat Completions. The key is stored encrypted on this computer, with a key that the operating system protects, and the window never sees it in plain text.",
  "正在测试…": "Testing…",
  "连接成功，模型可以使用。": "Connected. The model is ready to use.",
  "能连接，但模型没有按要求调用工具，导入岗位、生成简历等操作可能无法完成。建议换一个支持工具调用的模型。":
    "Connected, but the model did not call the tool it was asked to call. Importing jobs, generating resumes and similar work may fail. Choose a model that supports tool calling.",
  "模型服务一直没有回应。本机模型第一次加载较慢，可以稍后再试。":
    "The model service did not answer. A local model is slow to load the first time, so you can try again in a moment.",
  "请填写接口地址，它写在模型服务商的文档里": "Enter the API address. You find it in the provider's documentation.",
  "请填写模型名，它写在模型服务商的文档里": "Enter a model name. You find it in the provider's documentation.",
  "上下文长度无效，请填写 token 数，例如 128000": "The context length is not valid. Enter a number of tokens, for example 128000.",
  "这个名字像是图像、语音或向量模型，不能用来聊天和执行操作。建议换一个对话模型。":
    "This looks like an image, speech or embedding model. It cannot chat or carry out actions. Choose a chat model.",
  "这个模型在这个接口上不能执行操作（工具调用），建议换一个模型，例如 gpt-6-luna。":
    "This model cannot carry out actions (tool calls) through this kind of address. Choose another one, for example gpt-6-luna.",
  "这个模型一次能读的内容太少，长对话和写简历容易中断。建议换一个上下文 64K 以上的模型。":
    "This model reads too little at once: long chats and resume writing are likely to break off. Choose one with a context of 64K or more.",
};
