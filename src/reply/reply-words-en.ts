/** Replies in English. They promise nothing the user has not written down. */
import { dayText, rangeText, sharedZoneText, timeText, zoneText } from "./reply-time.js";
import type { AskItem, ReplyFacts, ReplyKind, ReplyLength, ReplyText } from "./reply-types.js";

const ASKED: Readonly<Record<AskItem, string>> = {
  time: "the exact time", place: "the address", link: "the meeting link", duration: "how long it will take",
  format: "the format (on site, video or phone)", interviewer: "who I will be meeting",
};

export function writeEnglish(kind: ReplyKind, length: ReplyLength, facts: ReplyFacts): ReplyText {
  const parts = BODIES[kind](facts, length === "mail").filter(Boolean);
  // A Chinese title after "Hi" reads as a mistake.
  const hello = facts.contact && !/(?:女士|先生|老师|工)$/u.test(facts.contact) ? `Hi ${facts.contact},` : "Hello,";
  const about = facts.interview?.type === "assessment" ? SUBJECTS[kind].replace(/\b([Ii])nterview\b/u,
    (_, first: string) => first === "I" ? "Assessment" : "assessment") : SUBJECTS[kind];
  if (length === "short") {
    const sign = facts.name ? ` — ${facts.name}` : "";
    return { subject: "", body: `${hello} ${parts.join(" ")}${sign}` };
  }
  return {
    subject: [`${about}${facts.role ? `: ${facts.role}` : ""}`, facts.name].filter(Boolean).join(" - "),
    body: [hello, ...parts, ["Best regards,", facts.name, facts.phone].filter(Boolean).join("\n")].join("\n\n"),
  };
}

const SUBJECTS: Readonly<Record<ReplyKind, string>> = {
  confirm: "Confirming the interview", times: "Interview time", ask: "Question about the interview", thanks: "Thank you",
  follow_up: "Following up", accept: "Accepting the offer", negotiate: "About the salary", extend: "Request to extend the offer deadline",
  decline: "About the offer", withdraw: "Withdrawing my application",
};

function job({ company, role }: ReplyFacts): string {
  const what = role ? `the ${role} role` : "the role";
  return company ? `${what} at ${company}` : what;
}

function round({ interview }: ReplyFacts): string {
  if (!interview) return "interview";
  const named: Partial<Record<string, string>> = {
    assessment: "assessment", hr: "HR interview", technical: "technical interview", phone: "phone interview",
    video: "video interview", onsite: "on-site interview",
  };
  return named[interview.type] ?? "interview";
}

/** "the video interview on Mon, Dec 28 at 14:00 (Beijing time, UTC+8)" */
function planned(facts: ReplyFacts): string {
  const { interview } = facts;
  if (interview?.start === undefined) return `the ${round(facts)}`;
  return `the ${round(facts)} on ${timeText(interview.start, interview.timeZone, "en")} (${zoneText(interview.timeZone, interview.start, "en")})`;
}

const shortDay = (at: number) => new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" }).format(at);

type Body = (facts: ReplyFacts, mail: boolean) => string[];

const BODIES: Readonly<Record<ReplyKind, Body>> = {
  confirm: (facts) => facts.moving ? [
    facts.moving === "agree" ? `Regarding ${job(facts)}: the new time works for me. I will be there for ${planned(facts)}.`
      : `Regarding ${job(facts)}: the new time is difficult for me. Could we keep ${planned(facts)} as arranged?`,
    "Thank you!",
  ] : [
    facts.picked ? `Thank you for offering times for ${job(facts)}. I would like to take ${planned(facts)}, and I will be there.` :
    `Thank you for the invitation for ${job(facts)}. I confirm that I will attend ${planned(facts)}.`,
    "I look forward to it.",
  ],
  times: (facts, mail) => {
    const moving = facts.interview?.start !== undefined;
    const lead = moving ? `I'm sorry, but I can no longer make ${planned(facts)}.`
      : `About the ${round(facts)} for ${job(facts)}:`;
    if (!facts.slots.length) {
      return [`${lead} ${moving ? "Could we find another time?" : "could we find a time that works?"}`, "Thank you!"];
    }
    const zone = sharedZoneText(facts.zone, facts.slots, "en");
    const times = facts.slots.map((slot) => rangeText(slot, facts.zone, "en"));
    const offer = moving ? "Would one of these times work instead" : "I am available at these times";
    return [
      mail ? `${lead} ${offer} (${zone})${moving ? "?" : ":"}\n${times.map((time) => `- ${time}`).join("\n")}`
        : `${lead} ${offer} (${zone}): ${times.join("; ")}${moving ? "?" : "."}`,
      "If none of them suits you, please suggest another time. Thank you!",
    ];
  },
  ask: (facts) => {
    const items = facts.missing.map((item) => ASKED[item]);
    const what = items.length > 1 ? `${items.slice(0, -1).join(", ")} and ${items.at(-1)}` : items[0] ?? "the details";
    return [`About ${planned(facts)} for ${job(facts)}: could you let me know ${what}?`, "Thank you!"];
  },
  thanks: (facts, mail) => [
    `Thank you for your time in the ${round(facts)} for ${job(facts)}.`,
    mail ? "Our conversation gave me a clearer picture of the work, and I remain very interested. Please let me know if I can send anything else."
      : "I remain very interested; let me know if I can send anything else.",
  ],
  follow_up: (facts) => {
    const since = facts.interview?.start !== undefined
      ? `I had the ${round(facts)} for ${job(facts)} on ${shortDay(facts.interview.start)}`
      : `I applied for ${job(facts)}${facts.appliedAt === undefined ? "" : ` on ${shortDay(facts.appliedAt)}`}`;
    return [`${since} and wanted to ask whether there is any news.`, "I'm still very interested and look forward to hearing from you."];
  },
  accept: (facts) => [
    `Thank you very much. I'm happy to accept the offer for ${job(facts)}.`,
    [
      facts.salary ? `The salary I have noted is ${facts.salary}; please correct me if that is wrong.` : "",
      facts.startDate ? `The start date I have noted is ${dayText(facts.startDate, "en")}; please tell me if it needs to change.` : "",
    ].filter(Boolean).join(" "),
    "Please let me know the next steps. I look forward to joining.",
  ],
  negotiate: (facts) => [
    `Thank you very much for the offer for ${job(facts)}. I'm looking forward to joining.`,
    `${facts.salary ? `The offer I have noted is ${facts.salary}. ` : ""}Given the responsibilities of the role and my experience, ` +
      `could we discuss the salary? Would ${facts.wanted?.trim() || "____"} be possible?`,
    "I'm also happy to hear about other parts of the package that could change. Thank you, and I look forward to your reply.",
  ],
  extend: (facts) => [
    `Thank you very much for the offer for ${job(facts)}.`,
    `I would like some time to consider it carefully${facts.replyBy ? ` (the current reply date is ${dayText(facts.replyBy, "en")})` : ""}. ` +
      (facts.extendTo ? `Could I have until ${dayText(facts.extendTo, "en")} to answer?` : "Could I have a few more days to answer?"),
    "Thank you for understanding.",
  ],
  decline: (facts) => [
    `Thank you very much for the offer for ${job(facts)}.`,
    "After careful thought, I have decided not to accept it. I'm sorry.",
    "I appreciate the time you and the team gave me, and wish you all the best.",
  ],
  withdraw: (facts) => [
    `After some thought, I have decided to withdraw my application for ${job(facts)}.`,
    facts.interview?.start === undefined ? "" : `Please cancel ${planned(facts)}.`,
    "Thank you for your time, and all the best.",
  ],
};
