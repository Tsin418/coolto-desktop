/** What the computer fills in by itself, and what it says is still left. */
export const quickFillMessages: Record<string, string> = {
  "资料里没有能直接填进这张表的内容。请在网页上自己填，提交由你自己点。": "Nothing in your material fits this form directly. Fill it in on the page; submitting is up to you.",
  "还没填完：核对时还有 {count} 处要你自己处理。处理好、检查整张表后，再点网页上的提交；提交后记录这次投递。":
    "Not finished: {count} {count|item was|items were} still yours when you checked. Finish what is left, check the whole form, then submit on the page and record the application.",
  "还没填完：核对时还有 {count} 处要你自己处理。处理好、检查整张表后，再点网页上的「{button}」送出；之后记录这次投递。":
    "Not finished: {count} {count|item was|items were} still yours when you checked. Finish what is left, check the whole form, then press “{button}” on the page and record the application.",
  "还空着：{names}。": "Still empty: {names}.",
  "还空着：{names} 等。": "Still empty: {names}, and more.",
  "没有连接模型，只填了资料里现成的栏。": "No model is connected, so only fields found in your material were filled in.",
  "本机已经按我的资料填好 {count} 栏，这些不要重写，只处理还空着的；最后和本机填的一起让我逐项核对。":
    "This computer has already filled {count} {count|field|fields} from my material. Do not rewrite them; handle only what is still empty, and let me check all of it together.",
};
