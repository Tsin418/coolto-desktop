export const providerErrorMessages: Record<string, string> = {
  "这个模型服务需要 API Key，请在「设置 → AI 接口」填写。":
    "This model service needs an API key. Enter it in Settings → AI provider.",
  "模型服务不接受这个 API Key。请在「设置 → AI 接口」检查 Key 是否填写正确、是否属于这个接口地址。":
    "The model service rejected this API key. In Settings → AI provider, check that the key is correct and belongs to this endpoint.",
  "模型服务拒绝了访问。请检查 API Key 是否有权使用这个模型，以及服务商是否支持你所在的地区。":
    "The model service refused access. Check that the API key may use this model and that the provider supports your region.",
  "模型服务的账户额度已用完或已欠费。请到服务商处充值，或在「设置 → AI 接口」换一个 API Key。":
    "The account at the model service has no quota left or has an unpaid balance. Top it up with the provider, or use another API key in Settings → AI provider.",
  "模型服务提示请求过于频繁，请稍后再试。如果一直出现，请到服务商处查看账户的用量限制。":
    "The model service says there are too many requests. Try again later. If this keeps happening, check your account's usage limits with the provider.",
  "模型服务找不到这个模型。请在「设置 → AI 接口」核对模型名；本机模型服务需要先下载该模型。":
    "The model service cannot find this model. Check the model name in Settings → AI provider. A local server needs the model downloaded first.",
  "这个接口地址没有提供模型服务。请在「设置 → AI 接口」核对接口地址，多数服务的地址以 /v1 结尾。":
    "There is no model service at this address. Check the endpoint URL in Settings → AI provider. Most services end with /v1.",
  "接口地址无效，请填写以 http:// 或 https:// 开头的完整地址":
    "The endpoint URL is not valid. Enter a full address starting with http:// or https://",
  "这个模型不支持工具调用，无法在 Coolto 中使用。请在「设置 → AI 接口」换一个支持工具调用的模型。":
    "This model does not support tool calling, so Coolto cannot use it. Choose one that does in Settings → AI provider.",
  "这次对话超过了模型能处理的长度。请新建对话、减少材料，或换用上下文更长的模型；如果服务能处理更长的内容，请在「设置 → AI 接口」填写它的上下文长度。":
    "This chat is longer than the model can handle. Start a new chat, use less material, or choose a model with a longer context. If the service can handle more, enter its context length in Settings → AI provider.",
  "模型服务不接受当前的回复长度上限。请用环境变量 LLM_MAX_TOKENS 设置一个更小的值，然后重启应用。":
    "The model service does not accept the current reply length limit. Set a smaller value in the LLM_MAX_TOKENS environment variable, then restart the app.",
  "模型服务不接受这次请求。请在「设置 → AI 接口」核对接口地址和模型名是否匹配。":
    "The model service did not accept this request. In Settings → AI provider, check that the endpoint URL and the model name match.",
  "模型把要执行的操作写成了文字，没有真正执行。可以再试一次；如果一直这样，请在「设置 → AI 接口」换一个支持工具调用的模型，或在本机模型服务里打开工具调用。":
    "The model wrote the action as text, so it was not carried out. Try again. If this keeps happening, choose a model that supports tool calling in Settings → AI provider, or turn on tool calling in your local model server.",
  "模型服务的内容审核拦下了这次请求或回答。请换一种说法、去掉可能敏感的内容后再试，或换一个模型。":
    "The content check of the model service blocked this request or its answer. Rephrase it, leave out what may be sensitive and try again, or use another model.",
  "模型服务在回答途中出错，这次没有写完。请稍后再试。":
    "The model service failed while answering, so the answer is not complete. Try again later.",
  "模型服务暂时出错，请稍后再试。":
    "The model service has a temporary problem. Try again later.",
  "连接不上本机模型服务。请先启动它，并在「设置 → AI 接口」核对接口地址和端口。":
    "Cannot connect to the model service on this computer. Start it first, then check the endpoint URL and port in Settings → AI provider.",
  "连接不上模型服务。请在「设置 → AI 接口」核对接口地址，并检查网络或代理。":
    "Cannot connect to the model service. Check the endpoint URL in Settings → AI provider, and your network or proxy.",
  "无法与模型服务建立安全连接。请核对接口地址开头是 http 还是 https，并检查代理或证书。":
    "Cannot make a secure connection to the model service. Check whether the endpoint URL should start with http or https, and check your proxy or certificate.",
};
