import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from "vue";

import type { ApplyPackage, ApplyReferral, ApplyResumeChoice, ApplyWay, JobRepositorySnapshot } from "@desktop/types";
import { referralFor } from "../../../../apply/referral";
import { saveBeforeLeaving } from "../app/save-before-leaving";
import { desktopErrorMessage } from "../chat/desktop-error-message";
import { desktopApi } from "../lib/desktop-api";
import { applyResumeOptions, chosenResume } from "./apply-resume-options";
import { carriedResume, nextWay, type ApplyCarried } from "./apply-carry";
import { unsavedApplyWork } from "./unsaved-apply-work";

/** The job, everything that can be sent to it, and what was chosen for it before. */
export function useApplyJob(
  jdId: string, carried: ApplyCarried = {}, picked: (used: ApplyCarried) => void = () => undefined,
) {
  const snapshot = shallowRef<JobRepositorySnapshot>();
  const ready = shallowRef<ApplyPackage>();
  const loading = ref(true);
  const error = ref("");
  const pickedWay = ref<ApplyWay>();
  const pickedResume = ref<ApplyResumeChoice>();
  let turn = 0;

  const job = computed(() => snapshot.value?.jds.find((jd) => jd.id === jdId));
  const way = computed<ApplyWay>(() =>
    pickedWay.value ?? ready.value?.draft.way ?? (job.value ? nextWay(job.value, carried.way) : "web"));
  const resumes = computed(() => snapshot.value ? applyResumeOptions(snapshot.value, jdId) : []);
  const resume = computed(() => chosenResume(resumes.value, pickedResume.value ?? ready.value?.draft.resume ?? null, carried.resume));

  /** Typed here or before; else who referred the user to this company before. */
  const referralKey = `${jdId} contact`;
  const typedReferral = ref(unsavedApplyWork.get(referralKey) as ApplyReferral | undefined);
  const ownReferral = computed(() => typedReferral.value ?? ready.value?.draft.referral);
  const referral = computed<ApplyReferral>(() => typedReferral.value ?? ready.value?.referral ?? { contact: "", code: "" });
  /** What goes into the record; see `referralFor`. */
  const sentReferral = computed(() => referralFor(
    { way: way.value, ...(ownReferral.value ? { referral: ownReferral.value } : {}) }, ready.value?.referral,
  ));
  /** The fields also show for another way once something was typed, so nothing goes along unseen. */
  const showReferral = computed(() => way.value === "referral" || Boolean(ownReferral.value?.contact || ownReferral.value?.code));
  function typeReferral(value: ApplyReferral): void { typedReferral.value = { ...value }; }
  async function saveReferral(): Promise<void> {
    const typed = typedReferral.value;
    if (!typed) return;
    unsavedApplyWork.set(referralKey, typed);
    await desktopApi.apply.saveChoice({ jdId, referral: { ...typed } }).then(
      () => { if (typedReferral.value === typed) unsavedApplyWork.delete(referralKey); }, () => undefined);
  }

  async function load(): Promise<void> {
    const mine = ++turn;
    try {
      const [assets, prepared] = await Promise.all([
        desktopApi.jobAssets.get(), desktopApi.apply.get(jdId).catch((cause: unknown) => ({ cause })),
      ]);
      if (mine !== turn) return;
      const gone = !assets.jds.some((jd) => jd.id === jdId);
      if ("cause" in prepared && !gone) throw prepared.cause;
      snapshot.value = assets;
      ready.value = "cause" in prepared ? undefined : prepared;
      error.value = "";
    } catch (cause) {
      if (mine === turn) error.value = desktopErrorMessage(cause);
    } finally {
      if (mine === turn) loading.value = false;
    }
  }

  /** Not being able to remember a choice does not stop anybody from applying. */
  function pickWay(value: ApplyWay): void {
    pickedWay.value = value;
    picked({ way: value });
    void desktopApi.apply.saveChoice({ jdId, way: value }).catch(() => undefined);
  }
  function pickResume(value: string): void {
    const option = resumes.value.find((item) => item.value === value);
    if (!option) return;
    const own = carriedResume(option);
    if (own) picked({ resume: own });
    useResume(option.choice);
  }
  function useResume(choice: ApplyResumeChoice): void {
    pickedResume.value = { ...choice };
    void desktopApi.apply.saveChoice({ jdId, resume: { ...choice } }).catch(() => undefined);
  }

  async function uploadResume(): Promise<void> {
    error.value = "";
    try {
      const file = await desktopApi.deliveryResumeFiles.importFile();
      if (!file) return;
      // Chosen before the list is read again: another change may read it at the same time.
      useResume({ kind: "file", id: file.id });
      picked({ resume: { kind: "file", id: file.id } });
      await load();
    } catch (cause) { error.value = desktopErrorMessage(cause); }
  }

  let unsubscribe: (() => void) | undefined;
  // The referral is saved when its field is left; quitting from inside the field must save it too.
  let forget: (() => void) | undefined;
  onMounted(() => {
    forget = saveBeforeLeaving(saveReferral);
    unsubscribe = desktopApi.data.onChanged(() => void load());
    void load();
  });
  onBeforeUnmount(() => {
    forget?.();
    void saveReferral();
    turn += 1;
    unsubscribe?.();
  });

  return {
    error, job, load, loading, pickResume, pickWay, ready, resume, resumes, uploadResume, way,
    referral, saveReferral, sentReferral, showReferral, typeReferral,
  };
}

export type ApplyJob = ReturnType<typeof useApplyJob>;
