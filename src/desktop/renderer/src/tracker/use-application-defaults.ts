import { watch, type Ref } from "vue";

import type { ApplicationReferenceOptions, ApplyPackage, JobRepositoryJd } from "@desktop/types";
import { DELIVERY_METHODS, suggestedWay } from "../apply/apply-ways";
import { desktopApi } from "../lib/desktop-api";
import type { ApplicationFormModel } from "./application-form";

type ApplySavedDraft = ApplyPackage["draft"];

/**
 * A new record starts with what would most likely be true: the resume and the way chosen for the job
 * in the apply panel, else the preferred resume and what the posting says. Whatever the user or the
 * page that opened the form set is left alone.
 */
export function useApplicationDefaults(
  form: Ref<ApplicationFormModel>, references: () => ApplicationReferenceOptions, into: (change: () => void) => void,
): void {
  /** What was last put in here; a field that differs was chosen by somebody else. */
  const own = {
    resume: form.value.resumeId || form.value.resumeFileId ? undefined : "|",
    way: form.value.deliveryMethod === "manual" ? "manual" : undefined,
  };
  let turn = 0;
  const resumeNow = () => `${form.value.resumeId}|${form.value.resumeFileId}`;

  async function apply(): Promise<void> {
    const mine = ++turn;
    const jdId = form.value.jdId;
    // Not being able to read either only means fewer defaults.
    const read = <T>(work: () => Promise<T>) => Promise.resolve().then(work).catch(() => undefined);
    const [draft, job] = jdId ? await Promise.all([
      read(async () => (await desktopApi.apply.get(jdId)).draft),
      read(async () => (await desktopApi.jobAssets.get()).jds.find((jd) => jd.id === jdId)),
    ]) : [undefined, undefined];
    if (mine !== turn) return;
    into(() => fill(draft, job));
  }

  function fill(draft: ApplySavedDraft | undefined, job: JobRepositoryJd | undefined): void {
    const { files = [], resumes } = references();
    if (own.resume === resumeNow()) {
      const chosen = draft?.resume;
      const library = chosen?.kind === "library" && resumes.some(({ id }) => id === chosen.id) ? chosen.id : "";
      const file = library ? "" : (chosen?.kind === "file" ? files.find(({ id }) => id === chosen.id) : undefined)?.id ??
        files.find(({ preferred }) => preferred)?.id ?? "";
      Object.assign(form.value, { resumeId: library, resumeFileId: file });
      own.resume = resumeNow();
    }
    if (own.way === form.value.deliveryMethod) {
      const way = draft?.way ?? (job && suggestedWay(job));
      // Without an address or a word about it, "web" would be a guess.
      const known = draft?.way || way !== "web" || Boolean(job?.sourceUrl);
      form.value.deliveryMethod = way && known ? DELIVERY_METHODS[way] : "manual";
      own.way = form.value.deliveryMethod;
    }
  }

  watch([() => form.value.jdId, () => references().files?.length], () => void apply(), { immediate: true });
}
