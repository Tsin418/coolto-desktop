/** English of booked tasks that are finished along the way, a canceled interview that is rebooked, and a time that is negotiated. */
export const looseEndMessages: Record<string, string> = {
  "一并完成的待办": "Also marks as done",
  "这条投递还有「选面试时间」之类的待办，看不出这次约的是不是它，没有替你完成。":
    "This application still has a task to book a time. It is not clear that this is the one you booked, so it is left open.",
  "同时把原来的面试标为取消": "Also cancel the old interview",
  "对方取消了哪一场面试？": "Which interview did they cancel?",
  "取消通知写的时间和记录的对不上。取消的是哪一场？": "The time in the cancellation matches no saved interview. Which one is off?",
  "都不取消": "Cancel none",
  "对方想改时间。可以的话点一个：": "They ask to move the time. Pick one that works:",
  "对方想改到下面的日子。可以的话填上几点：": "They ask to move to one of these days. If one works, fill in the hour:",
  "对方想改时间。原文的新时间读不准，请在下面填：": "They ask to move the time. The new one could not be read; fill it in below:",
  "原来的时间（{time}）在你答应之前仍然有效。": "The old time ({time}) stands until you agree.",
  "原来的时间在你答应之前仍然有效。": "The old time stands until you agree.",
  "{day} 几点": "Hour on {day}",
  "写同意的回复": "Write a yes",
  "原来的时间更好": "The old time is better",
  "另提时间": "Suggest other times",
  "面试时间已经改好。别忘了回复对方。": "The interview time is changed. Remember to reply.",
};
