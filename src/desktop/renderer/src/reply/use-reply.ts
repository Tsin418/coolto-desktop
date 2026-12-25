/** The reply on screen: what was chosen, the text written from it, and what the user changed. */
import { computed, onMounted, reactive, ref, shallowRef } from "vue";

import type { DesktopApi } from "@desktop/types";
import { missingDetails } from "../../../../reply/reply-context.js";
import { freeSlots } from "../../../../reply/reply-slots.js";
import { personName, replySubject } from "../../../../reply/reply-source.js";
import { offeredText, salaryText } from "../../../../reply/reply-terms.js";
import type { AskItem, ReplyKind, ReplyLang, ReplyLength, ReplyTime } from "../../../../reply/reply-types.js";
import { writeReply } from "../../../../reply/write-reply.js";
import { ipcErrorText } from "../app/ipc-error-text";
import type { ReplyRequest } from "./open-reply.js";
import { readReplyData, type ReplyData } from "./reply-data.js";

export function useReply(api: DesktopApi, request: ReplyRequest) {
  const data = shallowRef<ReplyData>();
  const error = ref<string>();
  const kind = ref<ReplyKind>();
  const lang = ref<ReplyLang>("zh");
  const length = ref<ReplyLength>("short");
  const slots = shallowRef<ReplyTime[]>([]);
  const asked = shallowRef<AskItem[]>([]);
  const extendTo = ref("");
  const wanted = ref("");
  const terms = reactive({ salary: true, start: true });
  const to = ref("");
  const subjects = reactive<Record<string, string>>({});
  const bodies = reactive<Record<string, { text: string; from: string }>>({});
  const deviceZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

  /** The one a new time replaces, or the past one that a thank-you or a follow-up is about. */
  const interview = computed(() => {
    const context = data.value?.context;
    if (!context) return undefined;
    return kind.value === "thanks" || kind.value === "follow_up" ? context.past : context.upcoming;
  });
  const zone = computed(() => interview.value?.timezone || deviceZone);

  async function load(): Promise<void> {
    error.value = undefined;
    try {
      const now = Date.now();
      const read = await readReplyData(api, request, now);
      lang.value = read.lang;
      to.value = read.source.to;
      length.value = read.source.to || read.source.subject ? "mail" : "short";
      const asks = request.kind && read.context.kinds.includes(request.kind) ? request.kind : undefined;
      data.value = read;
      kind.value = asks ?? read.context.suggested;
      const upcoming = read.context.upcoming;
      slots.value = freeSlots({
        now, zone: upcoming?.timezone || deviceZone, deviceZone, minutes: upcoming?.durationMinutes ?? 60,
        interviews: read.interviews, refused: request.proposed?.refused,
      });
      asked.value = missingDetails(upcoming);
    } catch (cause: unknown) {
      error.value = ipcErrorText(cause, "没能读取这条投递，请重试");
    }
  }
  onMounted(load);

  const written = computed(() => {
    const read = data.value;
    if (!read || !kind.value) return undefined;
    const { application } = read;
    const about = interview.value;
    const start = about?.scheduledAt ? Date.parse(about.scheduledAt) : undefined;
    const offer = application.offer;
    const greeted = kind.value === "thanks" ? personName(about?.interviewer) : "";
    return writeReply(kind.value, lang.value, length.value, {
      company: application.companyName, role: application.roleName, name: read.name, phone: read.phone,
      contact: greeted || personName(application.contact),
      interview: about && {
        round: about.roundNumber, type: about.interviewType, timeZone: zone.value,
        ...start === undefined ? {} : { start },
      },
      appliedAt: application.appliedAt ? Date.parse(application.appliedAt) : undefined,
      slots: slots.value, zone: zone.value, missing: asked.value, ...request.proposed?.moving ? { moving: request.proposed.moving }
        : request.proposed?.start ? { picked: true } : {},
      salary: terms.salary ? (kind.value === "negotiate" ? offeredText : salaryText)(offer, lang.value) : "",
      wanted: wanted.value,
      startDate: terms.start ? offer?.startDate ?? "" : "",
      replyBy: offer?.replyBy ?? "", extendTo: extendTo.value,
    });
  });

  const key = computed(() => `${kind.value}:${lang.value}:${length.value}`);
  const body = computed({
    get: () => bodies[key.value]?.text ?? written.value?.body ?? "",
    set: (text: string) => { bodies[key.value] = { text, from: bodies[key.value]?.from ?? written.value?.body ?? "" }; },
  });
  const subject = computed({
    get: () => subjects[key.value] ??
      (replySubject(data.value?.source.subject ?? "", lang.value) || (written.value?.subject ?? "")),
    set: (text: string) => { subjects[key.value] = text; },
  });
  /** Something was chosen differently after the user changed the text. */
  const outdated = computed(() => {
    const own = bodies[key.value];
    return own !== undefined && own.from !== written.value?.body;
  });
  const rewrite = (): void => { delete bodies[key.value]; };
  const edited = computed(() => Object.keys(bodies).length > 0 || Object.keys(subjects).length > 0);

  return {
    request, data, error, kind, lang, length, slots, asked, extendTo, wanted, terms, to, interview, zone, deviceZone, body, subject,
    outdated, edited, rewrite, load,
  };
}

export type Reply = ReturnType<typeof useReply>;
