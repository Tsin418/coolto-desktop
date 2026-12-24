/** Connecting a model: the first page, the AI settings, and the cards of the empty chat. */
export const firstRunMessages: Record<string, string> = {
  "粘贴你的 API Key": "Paste your API key",
  "连上模型就能开始聊天、写简历、投递。Key 加密保存在这台电脑，只发给你选的模型服务。":
    "Connect a model to chat, write resumes and apply. The key is stored encrypted on this computer and is sent only to the model service you choose.",
  "在这里粘贴": "Paste it here",
  "连接": "Connect",
  "正在连接…": "Connecting…",
  "开始使用": "Start",
  "没有 Key？": "No key yet?",
  "去 DeepSeek 创建": "Create one at DeepSeek",
  "推荐它：国内可直接注册，按用量付费，价格低，支持 Coolto 需要的工具调用。":
    "Recommended: easy to sign up for in China, pay as you go, low prices, and it supports the tool calls Coolto needs.",
  "用本机模型或其他服务": "Use a local model or another service",
  "去这家服务商创建 Key": "Create a key at this provider",
  "先看示例": "See an example first",
  "先不连接，进去看看": "Look around without a model",
  "不连接也能存岗位、记录投递、逛招聘网站。": "Without a model you can still save jobs, record applications and browse job sites.",
  "正在打开…": "Opening…",
  "退出示例": "Leave the example",
  "示例看完了": "That was the example",
  "示例会全部清理，不会留在你的数据里。接下来换成你自己的简历和岗位。":
    "All samples are removed and none of them stays in your data. Next, use your own resume and jobs.",
  "清理示例，开始使用": "Remove samples and start",

  "这个 Key 是哪家的？": "Which service is this key from?",
  "看起来是 {name} 的 Key，已经选好。": "This looks like a key from {name}, so it is selected.",
  "好几家的 Key 长得一样，Coolto 不会拿它去逐家试。": "Keys of several services look the same, and Coolto does not try yours at each of them.",
  "选择模型服务": "Choose a model service",
  "选择或填写模型名": "Choose or enter a model name",
  "留空会自动选一个合适的": "Leave empty to have a suitable one chosen",
  "高级": "Advanced",
  "推荐": "Recommended",
  "正在读取模型列表…": "Reading the list of models…",
  "列表里没有这个名字，会按你写的使用。": "This name is not in the list. It is used as you typed it.",
  "还有更多，输入几个字可以缩小范围。": "There are more. Type a few letters to narrow the list.",
  "正在读取可用的模型…": "Reading which models you can use…",
  "正在测试 {model}…": "Testing {model}…",
  "已连接 {name} · {model}": "Connected to {name} · {model}",
  "已切换到 {name} · {model}": "Now using {name} · {model}",
  "已保存 {name} · {model}，还没有测试通过。": "Saved {name} · {model}. It has not passed a test yet.",
  "仍然保存": "Save anyway",
  "仍然保存，换掉原来的 Key": "Save anyway and replace the saved key",
  "继续刚才的操作": "Go on with what you were doing",
  "已连接的服务": "Connected services",
  "使用中": "In use",
  "切换到它": "Use this one",
  "移除": "Remove",
  "确认移除": "Confirm removal",
  "没有找到这个已保存的服务，请重新连接": "This saved service was not found. Connect it again.",
  "选一家模型服务，粘贴它的 API Key。设置只保存在这台电脑，请求直接发给那家服务。":
    "Choose a model service and paste its API key. The settings stay on this computer, and requests go straight to that service.",

  "还没有连接 AI 模型。请在「设置 → AI 接口」粘贴 API Key。": "No AI model is connected yet. Paste an API key in Settings → AI provider.",
  "请粘贴 API Key。": "Paste an API key.",
  "请先选这个 Key 是哪家的。": "First choose which service this key is from.",
  "请选一个模型，再点“连接”。": "Choose a model, then select Connect.",
  "没能读到这个服务的模型列表。请填写模型名，它写在服务商的文档里，再点“连接”。":
    "The list of models could not be read. Enter the model name from the provider's documentation, then select Connect.",
  "这个服务里还没有可以聊天的模型。请先在那边下载或开通一个，再点“连接”。":
    "This service has no model for chatting yet. Download or activate one there, then select Connect.",
  "这个 Key 没有通过。请检查有没有复制完整、选的服务对不对；国内站和国际站的 Key 不通用。":
    "The service did not accept this key. Check that it was copied completely and that the right service is selected. Keys of a Chinese site and its international site are not interchangeable.",
  "Key 可以用，但额度已用完或欠费。请到服务商处充值后再连接，或换一个 Key。":
    "The key works, but it has no credit left. Top it up at the provider and connect again, or use another key.",
  "这个 Key 用不了这个模型。请换一个模型；有的服务要先在控制台开通，本机模型要先下载。":
    "This key cannot use this model. Choose another one. Some services need it to be activated in their console first, and a local model has to be downloaded.",
  "这个接口地址没有提供模型服务。请核对接口地址，多数服务的地址以 /v1 结尾。":
    "There is no model service at this address. Check the address; most of them end in /v1.",
  "这个模型不支持工具调用，无法在 Coolto 中使用。请换一个模型。": "This model does not support tool calls, so Coolto cannot use it. Choose another model.",
  "模型服务不接受这次请求。请核对接口地址和模型是否匹配，或换一个模型。":
    "The model service did not accept the request. Check that the address and the model belong together, or choose another model.",
  "连接不上本机模型服务。请先启动它，并核对接口地址和端口。": "The local model service cannot be reached. Start it, then check the address and port.",
  "连接不上这个服务。请检查网络或代理；海外服务需要能访问海外网络。":
    "This service cannot be reached. Check your network or proxy. Services outside China need a network that reaches them.",

  "推荐：国内可直接注册，按用量付费，价格低，支持 Coolto 需要的工具调用。":
    "Recommended: easy to sign up for in China, pay as you go, low prices, and it supports the tool calls Coolto needs.",
  "需要能访问海外网络。": "Needs a network that reaches services outside China.",
  "国内站和国际站的 Key 不通用。": "Keys of the Chinese site and the international site are not interchangeable.",
  "先在火山方舟控制台开通要用的模型，否则会提示找不到模型。":
    "Activate the model in the Volcengine Ark console first; otherwise it is reported as not found.",
  "一个 Key 可以用多家的模型。需要能访问海外网络。": "One key for the models of many providers. Needs a network that reaches services outside China.",
  "通义千问（阿里百炼）": "Qwen (Alibaba Model Studio)",
  "豆包（火山方舟）": "Doubao (Volcengine Ark)",
  "Kimi（月之暗面）": "Kimi (Moonshot AI)",
  "智谱 GLM": "Zhipu GLM",
  "硅基流动": "SiliconFlow",
  "文心一言（百度千帆）": "ERNIE (Baidu Qianfan)",
  "腾讯混元（TokenHub）": "Hunyuan (Tencent TokenHub)",
  "Claude（Anthropic）": "Claude (Anthropic)",
  "Gemini（Google）": "Gemini (Google)",
  "Kimi 国际站": "Kimi international",
  "通义千问 国际站（新加坡）": "Qwen international (Singapore)",
  "MiniMax 国际站": "MiniMax international",
  "Ollama（本机）": "Ollama (this computer)",
  "LM Studio（本机）": "LM Studio (this computer)",

  "从哪一步开始？": "Where do you want to start?",
  "聊天、整理经历和写简历需要连接 AI 模型。存岗位、记录投递、逛招聘网站不需要 Key，现在就能用。":
    "Chatting, organizing experience and writing resumes need an AI model. Saving jobs, recording applications and browsing job sites work now, without a key.",
  "连接 AI 模型": "Connect an AI model",
  "先存一个岗位": "Save a job first",
  "记录一次投递": "Record an application",
  "逛招聘网站": "Browse job sites",
  "先放一份你的简历": "Start with your resume",
  "可以直接用原件投递；也可以整理成经历，之后为每个岗位各写一份简历。":
    "Apply with the original file, or turn it into experience entries and get a resume written for each job.",
  "我已有简历，直接用它投": "I have a resume; apply with it",
  "上传简历，整理成经历": "Upload a resume and sort it into experience",
  "粘贴岗位描述或链接": "Paste a job description or link",
  "经历有了，接下来写简历": "You have experience entries; next, a resume",
  "先生成一份通用简历，或者粘贴一个岗位，为它单独写一份。": "Create a general resume, or paste a job to get one written for it.",
  "接下来选一个岗位": "Next, choose a job",
  "岗位有了，接下来写简历": "You have a job; next, a resume",
  "按你的经历为它写一份，写好就能投递。已经有简历的话，也可以直接用原件。":
    "Get one written for it from your experience, then apply. If you already have a resume, you can use the original file.",
  "为“{title}”写一份简历": "Write a resume for “{title}”",
  "把岗位描述或链接粘贴进来，或者到招聘网站上找。": "Paste a job description or link, or look on the job sites.",
  "自己填一个岗位": "Enter a job by hand",
  "可以投递了": "Ready to apply",
  "投递前你会看到要用的简历和要填的内容，提交由你自己点。":
    "Before applying you see the resume and what will be filled in. You select Submit yourself.",
  "投递“{title}”": "Apply for “{title}”",
  "这个岗位": "this job",
  "已经投了，记录一次": "Already applied; record it",
  "已保存《{file}》，投递时可以直接用它。": "Saved “{file}”. You can apply with it directly.",
};
