/** What the app says when two things the user does at once would get in each other's way. */
export const togetherMessages: Record<string, string> = {
  "表格导入（{done} / {total}）": "The table import ({done} of {total})",
  "撤销导入（{done} / {total}）": "Undoing the import ({done} of {total})",
  "{work}还没有做完，请等它完成或停下后再试。": "{work} is still running. Wait until it ends, or stop it, then try again.",
  "{work}还没有做完。现在退出会停在这里：已经完成的会留下，其余的不会继续。":
    "{work} is still running. If you quit now it stops here: what is done stays, the rest will not go on.",
  "刚才在别处已经记录过这条投递": "It was recorded elsewhere a moment ago",
  "邮箱里有这家公司的通知还没核对，回复前先看一眼。": "There is mail from this company you have not checked. Take a look before you answer.",
  "还有事情没有做完": "Something is still running",
  "停下并退出": "Stop and quit",
  "继续等": "Keep waiting",
  "“{forms}”还开着。返回可以先保存；打开别的页面，刚才填写的内容会丢失。":
    "“{forms}” is still open. Go back to save it first. If you open another page, what you typed will be lost.",
  "不保存，直接打开": "Open without saving",
  "“{forms}”里填写的内容还没有保存，请先保存或关掉它，再恢复。":
    "What you typed in “{forms}” is not saved. Save it or close it first, then restore.",
};
