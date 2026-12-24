const LINK = /https?:\/\/[^\s，。；、（）()【】《》"'<>]+/gu;
const MEETING =
  /meeting\.tencent\.com|voovmeeting|zoom\.(?:us|com\.cn)|teams\.(?:microsoft|live)\.com|meet\.google\.com|(?:vc|meetings?)\.(?:feishu|larksuite)|meeting\.dingtalk|webex\.com|showmebug|nowcoder|mokahr/iu;
/** Words in front of the link of an interview or a test; "查看隐私政策" has none of them. */
const LEADS_THERE = /地[点址]|会议|链接|入会|面试|笔试|测评|作答|点击|进入|\b(?:join|link|location|meeting|interview|assessment|test)\b/iu;

/** Where the interview takes place, when the notice names one place for it. */
export function noticePlace(text: string): string | undefined {
  const links = [...text.matchAll(LINK)].map((match) => ({
    url: match[0].replace(/[.,;:!?]+$/u, ""),
    before: text.slice(Math.max(0, match.index - 40), match.index),
  }));
  const urls = new Set(links.map((item) => item.url));
  const meetings = new Set([...urls].filter((url) => MEETING.test(url)));
  if (meetings.size === 1) return [...meetings][0];
  if (meetings.size === 0 && urls.size === 1 && LEADS_THERE.test(links[0]!.before) && !/退订|unsubscribe/iu.test(links[0]!.before)) {
    return [...urls][0];
  }
  if (urls.size > 0) return undefined;
  const address = /(?:面试地[点址]|笔试地[点址]|公司地址|地\s*[点址]|\b(?:location|address))\s*[:：]\s*([^\n。；;]{4,120})/iu.exec(text)?.[1]
    ?.split(/[，,]\s*(?=联系|电话|请|需|务必|携带|到|届时|如|并|期待|收到|找)/u)[0];
  const number = /(?:腾讯会议|会议号|会议\s*ID|meeting id)[^\d\n]{0,8}\d(?:[\d -]{7,13})\d/iu.exec(text)?.[0];
  return address?.trim() ?? number?.trim();
}

export function noticeInterviewer(text: string): string | undefined {
  return /(?:面试官|\binterviewers?)\s*[:：]\s*([^\n，。；;,]{2,40})/iu.exec(text)?.[1]?.trim();
}
