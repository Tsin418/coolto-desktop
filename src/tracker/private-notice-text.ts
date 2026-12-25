/** What a system notification says when the user wants no company or role on the screen. */
export function privateNoticeText(at: string | undefined, language: "zh-CN" | "en-US"): { title: string; body: string } {
  const english = language === "en-US";
  // A day without a time, such as the last day of an Offer, stays a day.
  const dated = /^\d{4}-\d{2}-\d{2}$/u.test(at ?? "");
  const moment = Date.parse(dated ? `${at}T12:00:00` : at ?? "");
  const body = !Number.isFinite(moment) ? "" : new Date(moment).toLocaleString(language, {
    month: "long", day: "numeric", weekday: "short",
    ...dated ? {} : { hour: "2-digit", minute: "2-digit", hour12: english },
  });
  return { title: english ? "Something on your schedule" : "有一个日程", body };
}
