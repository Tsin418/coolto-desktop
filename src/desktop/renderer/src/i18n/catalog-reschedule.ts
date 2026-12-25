/** A notice that moves an interview, and the choice between saved interviews. */
export const rescheduleMessages: Record<string, string> = {
  "只认出了原来的时间，没有新时间。收到新时间后再贴一次，或在上面的原文里补上新时间。":
    "Only the old time was recognized, there is no new one. Paste the message with the new time when it comes, or add the new time to the text above.",
  "分不清哪个是原来的时间、哪个是新时间，所以没有改。可以在上面的原文里删掉旧时间、只留新时间，或点“交给助手识别”。":
    "It is not clear which time is the old one and which the new one, so nothing was changed. Delete the old time from the text above, or let the assistant read it.",
  "看不出这场面试最后定在什么时间，所以没有改。等对方确定后再贴一次，或在上面的原文里只留下确定的时间，也可以点“交给助手识别”。":
    "It is not clear when the interview now takes place, so nothing was changed. Paste the message again when the time is settled, keep only the settled time in the text above, or let the assistant read it.",
  "新时间没有写上午还是下午。请在上面的原文里补上（例如“下午4点”），或点“交给助手识别”。":
    "The new time does not say morning or afternoon. Add it to the text above (for example “4 PM”), or let the assistant read it.",
  "记录里已经有面试，时间和这条通知不一样。是它改了时间，还是另外一场？":
    "You already saved an interview at another time than this message says. Has it moved, or is this another one?",
  "认不出说的是哪一场面试，请选一下。": "The message does not say which interview it means. Choose one.",
  "通知写的原来时间和记录的对不上。请对照原文选一下是哪一场。":
    "The old time in the message does not match what you saved. Compare and choose the interview.",
  "这封邮件到达之后，记录的面试改过。它可能已经过时，请对照一下再选。":
    "The saved interview was changed after this mail arrived, so the mail may be out of date. Compare before you choose.",
  "另外一场面试": "Another interview",
  "取消这一场": "Cancel this one",
  "这一场改了时间": "This one has moved",
  "原来记的保持不变，再加一场": "What you saved stays. Also add",
  "原来": "Was",
  "改为": "now",
  "原来没有记时间": "No time was saved",
  "新时间是按记录里原来的时间推算的，请对照原文核对": "The new time was worked out from the time you saved. Compare it with the message.",
  "刚才选的那场面试已经删掉或结束了，请重新选一下。": "The interview you picked was deleted or is over. Choose again.",
  "这场面试刚改过。如果就是按这条通知改的，请不要再保存一次":
    "This interview was changed a short while ago. If that was because of this message, do not save it again",
  "通知里没有写全新的日期和时间，记录里也没有可以推算的那场面试。请把新时间补进上面的原文，或交给助手识别":
    "The message does not give the full new date and time, and there is no saved interview to work it out from. Add the new time to the text above, or let the assistant read it",
  "通知只说了提前或推迟多久，记录里这场面试没有时间，算不出新时间。请把新时间补进上面的原文，或交给助手识别":
    "The message only says by how much the interview moves, and no time was saved for it. Add the new time to the text above, or let the assistant read it",
  "按记录的时间推算出来的结果和通知写的对不上。请对照原文改一下上面的内容，或交给助手识别":
    "The time worked out from what you saved does not match the message. Correct the text above, or let the assistant read it",
  "这场面试在收到这封邮件之后改过，不能再按“提前或推迟多久”推算。请在「投递与面试」里核对时间":
    "This interview was changed after the mail arrived, so the shift cannot be applied again. Check the time in your tracker",
};
