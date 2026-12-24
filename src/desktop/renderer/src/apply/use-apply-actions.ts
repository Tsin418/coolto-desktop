import { ref, watch, type Ref } from "vue";

import type { ApplyReferral, ApplyWay, JobRepositoryJd } from "@desktop/types";
import { unfilledParts } from "../../../../apply/unfilled-parts";
import { mailDraftLink } from "../../../shared/mail-draft-link";
import { openPresentedBrowser } from "../browser/open-presented-browser";
import { desktopErrorMessage } from "../chat/desktop-error-message";
import { localeCode, translate, translateFormat } from "../i18n/locale";
import { announce } from "../lib/announce";
import { desktopApi } from "../lib/desktop-api";
import type { ApplyResumeOption } from "./apply-resume-options";
import { appliedRecord } from "./apply-ways";
import { useApplyFill } from "./use-apply-fill";
import type { ApplyText } from "./use-apply-text";

interface ApplyActionsInput {
  job: Ref<JobRepositoryJd | undefined>;
  way: Ref<ApplyWay>;
  resume: Ref<ApplyResumeOption | undefined>;
  text: ApplyText;
  jobName: Ref<string>;
  /** The name of the file and the address a mail goes to. */
  attachmentName: Ref<string>;
  recipient: Ref<string | null>;
  recorded(applicationId: string, companyName: string): void;
  /** Who referred the user and the code, when they belong to this application. */
  referral?: Ref<ApplyReferral | undefined>;
  saveReferral?(): Promise<void>;
  /** The chat fills the form now, so the panel makes way for it. */
  filling?(): void;
}

export function useApplyActions(input: ApplyActionsInput) {
  const { job, way, resume, text } = input;
  const busy = ref<"start" | "export" | "record">();
  const error = ref("");
  /** What just happened and what is left to do. */
  const done = ref("");
  const exported = ref("");
  /** The user took the step that leads to applying, so recording it comes next. */
  const started = ref(false);
  /** The job was applied to before: when, and the record waits for a second click. */
  const repeated = ref<string | null>();
  let warnedOf = "";
  /** A record needs a company. For a job without one it is asked for here, once the user says they applied. */
  const company = ref<string>();

  async function run(kind: NonNullable<typeof busy.value>, action: () => Promise<void>): Promise<void> {
    if (busy.value) return;
    busy.value = kind;
    error.value = "";
    try { await action(); } catch (cause) { error.value = desktopErrorMessage(cause); } finally { busy.value = undefined; }
  }

  function say(message: string): void {
    done.value = message;
    announce(message);
  }

  async function copyText(value: string): Promise<void> {
    try { await navigator.clipboard.writeText(value); }
    catch { throw new Error(translate("没能复制，请选中文字后手动复制。")); }
  }

  async function savePdf(jd: JobRepositoryJd, chosen: ApplyResumeOption): Promise<void> {
    exported.value = "";
    const { filename } = await desktopApi.apply.exportResume({
      jdId: jd.id, resume: { ...chosen.choice }, name: input.attachmentName.value.trim() || chosen.title,
    });
    exported.value = filename;
  }

  const exportResume = () => run("export", async () => {
    if (!job.value || !resume.value) return;
    await savePdf(job.value, resume.value);
    say(translateFormat("已导出 {name}，在「下载」里的 Coolto 文件夹。", { name: exported.value }));
  });
  const showExport = () => run("export", async () => {
    if (job.value) await desktopApi.apply.showExport(job.value.id);
  });

  async function openPage(): Promise<void> {
    if (job.value?.sourceUrl) await openPresentedBrowser(desktopApi, { url: job.value.sourceUrl });
  }

  /** The file itself on the clipboard, to paste into a mail; false where that does not work. */
  async function putOnClipboard(jd: JobRepositoryJd, chosen: ApplyResumeOption): Promise<boolean> {
    await savePdf(jd, chosen);
    if (desktopApi.platform === "linux") return false;
    return desktopApi.apply.copyExport(jd.id).then(() => true, () => false);
  }
  const copyResumeFile = () => run("export", async () => {
    if (!job.value || !resume.value) return;
    await savePdf(job.value, resume.value);
    await desktopApi.apply.copyExport(job.value.id);
    say(translateFormat("{name} 已复制，可以粘贴到邮件里当附件。", { name: exported.value }));
  });
  const showResumeFile = () => run("export", async () => {
    if (!job.value || !resume.value) return;
    await savePdf(job.value, resume.value);
    await desktopApi.apply.showExport(job.value.id);
  });

  const filler = useApplyFill({ openPage, say, filling: () => input.filling?.(),
    job: () => (job.value?.sourceUrl ? { jdId: job.value.id, url: job.value.sourceUrl } : undefined) });
  const fillForm = () => run("start", async () => {
    const jd = job.value;
    if (!jd) return;
    await text.flush();
    await input.saveReferral?.();
    if (resume.value) await desktopApi.apply.saveChoice({ jdId: jd.id, resume: { ...resume.value.choice } }).catch(() => undefined);
    if (await filler.fill()) started.value = true;
  });

  /** "[到岗时间]" must not reach an employer by accident. Brackets may be meant, so a second click goes on. */
  function warnOfUnfilled(): void {
    const { subject, body } = text.text.value;
    const used = way.value === "email" ? [subject, input.attachmentName.value, body]
      : way.value === "chat" || way.value === "referral" ? [body] : [];
    const parts = unfilledParts(used.join("\n"), input.jobName.value).join(translate("、"));
    if (!parts || parts === warnedOf) return;
    warnedOf = parts;
    throw new Error(translateFormat("还没填好：{parts}。填好后再继续；要原样使用就再点一次。", { parts }));
  }

  /** The step of each way. Sending and submitting stay with the user. */
  const start = () => run("start", async () => {
    const jd = job.value;
    if (!jd) return;
    warnOfUnfilled();
    await text.flush();
    // The default resume counts as chosen once the user acts on it: a record made in the browser uses it.
    if (resume.value) void desktopApi.apply.saveChoice({ jdId: jd.id, resume: { ...resume.value.choice } }).catch(() => undefined);
    if (way.value === "web") {
      await openPage();
      say(translate("已在内置浏览器里打开。填好后由你检查并提交。"));
    } else if (way.value === "email") {
      await openMail(jd);
    } else if (way.value === "offline") {
      if (resume.value) {
        await savePdf(jd, resume.value);
        await desktopApi.apply.showExport(jd.id);
        say(translateFormat("已导出 {name}，可以打印带上。", { name: exported.value }));
      }
    } else {
      await copyText(text.text.value.body);
      const page = way.value === "chat" && jd.sourceUrl;
      if (page) await openPage();
      say(translate(page ? "已复制，并打开了岗位页。粘贴后由你发送。" : "已复制，粘贴后由你发送。"));
    }
    started.value = true;
  });

  async function openMail(jd: JobRepositoryJd): Promise<void> {
    const { subject, body } = text.text.value;
    // The clipboard needs this window in front, so it comes before any other opens.
    const fits = mailDraftLink(subject, body, input.recipient.value ?? "").withBody;
    if (!fits) await copyText(body);
    // A long text takes the clipboard already; then the file is dragged in.
    const pasted = Boolean(resume.value) && fits && await putOnClipboard(jd, resume.value!);
    if (resume.value) {
      if (!fits) await savePdf(jd, resume.value);
      await desktopApi.apply.showExport(jd.id);
    }
    await desktopApi.apply.openMail({ jdId: jd.id, to: input.recipient.value, subject, body });
    say([
      translate(fits ? "已打开邮件。" : "已打开邮件。正文较长，已经复制，请粘贴到邮件里。"),
      ...resume.value ? [pasted
        ? translateFormat("{name} 已复制，在邮件里按 {keys} 粘贴成附件；粘不上就从文件夹里拖进去。",
          { name: exported.value, keys: desktopApi.platform === "darwin" ? "⌘V" : "Ctrl+V" })
        : translateFormat("把文件夹里的 {name} 拖进邮件作为附件。", { name: exported.value })] : [],
      translate("检查后由你发送。"),
    ].join(localeCode() === "zh-CN" ? "" : " "));
  }

  const recordApplied = (again: boolean) => run("record", async () => {
    const jd = job.value;
    if (!jd) return;
    await text.flush();
    await input.saveReferral?.();
    const initial = appliedRecord(jd, way.value, resume.value?.choice, new Date(), input.referral?.value);
    if (!initial.companyName) {
      const named = company.value?.trim();
      if (!named) { company.value = ""; return; }
      initial.companyName = named;
    }
    const proposal = await desktopApi.applications.prepareCreate(initial);
    const last = jd.applications[0];
    if (!again && (proposal.duplicate || last)) {
      repeated.value = last?.appliedAt ?? last?.createdAt ?? null;
      return;
    }
    repeated.value = undefined;
    const { id } = await desktopApi.applications.executeProposal(proposal.id);
    announce(translate("已记录投递"));
    input.recorded(id, initial.companyName);
  });

  /** These do not wait: an export takes seconds, and the page is filled in meanwhile. */
  async function atOnce(action: () => Promise<unknown>, message = ""): Promise<void> {
    error.value = "";
    try {
      await action();
      if (message) say(message);
    } catch (cause) { error.value = desktopErrorMessage(cause); }
  }
  const copy = (value: string) => atOnce(() => copyText(value), translate("已复制"));
  let opening = false;
  async function openJobPage(): Promise<void> {
    // A double click is meant to open one page.
    if (opening) return;
    opening = true;
    await atOnce(openPage);
    opening = false;
  }
  const openOutside = () => atOnce(async () => {
    if (job.value?.sourceUrl) await desktopApi.shell.openExternal(job.value.sourceUrl);
  });

  // The copy that was made is of the resume, or has the name, chosen before.
  watch(() => [resume.value?.choice.kind, resume.value?.choice.id, input.attachmentName.value].join(), () => { exported.value = ""; done.value = ""; });

  return {
    busy, company, copy, copyResumeFile, done, error, exported, exportResume, fillForm, noModel: filler.noModel,
    openJobPage, openOutside, recordApplied, repeated, showExport, showResumeFile, start, started,
  };
}

export type ApplyActions = ReturnType<typeof useApplyActions>;
