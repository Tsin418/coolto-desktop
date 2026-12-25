/** Taking back a saved notice. */
export const noticeUndoMessages: Record<string, string> = {
  "打开这条投递": "Open this application",
  "投递信息": "Application details",
  "面试安排": "Interview",
  "没有撤销：这条投递已经删掉了。": "Not undone: this application has been deleted.",
  "没有撤销：保存之后{parts}又改过了。请到「投递与面试」里自己改。":
    "Not undone: changed since the save: {parts}. Please correct it yourself in Applications.",
  "已撤销。{hint}": "Undone. {hint}",
  "这一步已经撤销过，或者不能再撤销了。": "This was undone already, or can no longer be undone.",
  "日历里可能还留着刚才那场面试，请在日历应用里删掉它": "Your calendar may still show that interview. Please delete it there.",
  "日历里可能还是撤销前的时间，请打开这条投递重新加入日历":
    "Your calendar may still show the time from before the undo. Open this application and add it to the calendar again.",
  "如果刚才已经从日历里删掉了这场面试，请打开这条投递重新加入日历":
    "If you already deleted this interview from your calendar, open this application and add it again.",
};
