import { ref } from "vue";

import { commonMessages } from "./catalog-common.js";
import { runTerminalMessages } from "./catalog-run-terminal.js";
import { copyMessages } from "./catalog-copy.js";
import { agentTaskMessages } from "./catalog-agent-tasks.js";
import { agentTaskControlMessages } from "./catalog-agent-task-control.js";
import { browserShellMessages } from "./catalog-browser-shell.js";
import { detailMessages } from "./catalog-details.js";
import { formatMessages } from "./catalog-format.js";
import { domainMessages } from "./catalog-domain.js";
import { feedbackMessages } from "./catalog-feedback.js";
import { resumeAgentMessages } from "./catalog-resume-agent.js";
import { calendarMessages } from "./catalog-calendar.js";
import { onboardingMessages } from "./catalog-onboarding.js";
import { deliveryResumeMessages } from "./catalog-delivery-resume.js";
import { dataBackupMessages } from "./catalog-data-backup.js";
import { privacyMessages } from "./catalog-privacy.js";
import { profilePreferenceMessages } from "./catalog-profile-preference.js";
import { loopMessages } from "./catalog-loops.js";
import { materialMessages } from "./catalog-material.js";
import { resumeProgressMessages } from "./catalog-resume-progress.js";
import { settingsRepositoryMessages } from "./catalog-settings-repository.js";
import { approvalDraftMessages } from "./catalog-approval-drafts.js";
import { providerErrorMessages } from "./catalog-provider-errors.js";
import { savedLocallyMessages } from "./catalog-saved-locally.js";
import { fileMessages } from "./catalog-files.js";
import { formLabelMessages } from "./catalog-form-labels.js";
import { hostMessages } from "./catalog-host-messages.js";
import { hostChatMessages } from "./catalog-host-chat.js";
import { hostErrorMessages } from "./catalog-host-errors.js";
import { tourSampleMessages } from "./catalog-tour-samples.js";
import { aiProviderMessages } from "./catalog-ai-provider.js";
import { chatMessages } from "./catalog-chat.js";
import { jobMessages } from "./catalog-jobs.js";
import { mailMessages } from "./catalog-mail.js";
import { trackerMessages } from "./catalog-tracker.js";
import { mainlineMessages } from "./catalog-mainline.js";
import { fillMessages } from "./catalog-fill.js";
import { stepsMessages } from "./catalog-steps.js";
import { fillPadMessages } from "./catalog-fill-pad.js";
import { oldPageNameMessages } from "./catalog-old-page-names.js";
import { togetherMessages } from "./catalog-together.js";
import { companySearchMessages } from "./catalog-company-search.js";
import { slotMessages } from "./catalog-slots.js";
import { looseEndMessages } from "./catalog-loose-ends.js";

export type AppLocale = "zh-CN" | "en-US";

interface LocaleRuntime {
  navigator?: { language?: string };
  localStorage?: {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
  };
  document?: { documentElement: { lang: string } };
  addEventListener?: (
    type: "storage",
    listener: (event: { key: string | null; newValue: string | null }) => void,
  ) => void;
}

const STORAGE_KEY = "coolto-locale";
const runtime = (globalThis as { window?: LocaleRuntime }).window;
const stored = runtime?.localStorage?.getItem(STORAGE_KEY) ?? null;

/** The language chosen before; on a first start the one of the computer. */
export function firstLocale(chosen: string | null, system: string | undefined): AppLocale {
  if (chosen === "zh-CN" || chosen === "en-US") return chosen;
  return system && !/^zh\b/iu.test(system) ? "en-US" : "zh-CN";
}

export const appLocale = ref<AppLocale>(firstLocale(stored, runtime?.navigator?.language));

const messages: Record<string, string> = {
  ...oldPageNameMessages,
  ...tourSampleMessages,
  ...companySearchMessages,
  ...commonMessages,
  ...profilePreferenceMessages,
  ...dataBackupMessages,
  ...privacyMessages,
  ...runTerminalMessages,
  ...detailMessages,
  ...formatMessages,
  ...copyMessages,
  ...domainMessages,
  ...feedbackMessages,
  ...resumeAgentMessages,
  ...agentTaskControlMessages,
  ...agentTaskMessages,
  ...browserShellMessages,
  ...calendarMessages,
  ...onboardingMessages,
  ...deliveryResumeMessages,
  ...loopMessages,
  ...materialMessages,
  ...resumeProgressMessages,
  ...settingsRepositoryMessages,
  ...approvalDraftMessages,
  ...providerErrorMessages,
  ...savedLocallyMessages,
  ...fileMessages,
  ...formLabelMessages,
  ...hostMessages,
  ...hostChatMessages,
  ...hostErrorMessages,
  ...aiProviderMessages,
  ...chatMessages,
  ...jobMessages,
  ...mailMessages,
  ...trackerMessages,
  ...mainlineMessages,
  ...fillMessages,
  ...stepsMessages,
  ...fillPadMessages,
  ...togetherMessages,
  ...slotMessages,
  ...looseEndMessages,
};
let storageListening = false;

/** Every Chinese text of the app with its English. */
export function knownTexts(): Readonly<Record<string, string>> {
  return messages;
}

export function translate(source: string): string {
  if (appLocale.value === "zh-CN") return source;
  return messages[source] ?? source;
}

/** A fixed sentence on the first line, what a service itself said below it. */
export function translateLines(source: string): string {
  return source.split("\n").map(translate).join("\n");
}

export function translateFormat(
  source: string,
  values: Record<string, string | number>,
): string {
  let result = translate(source);
  for (const [key, value] of Object.entries(values)) {
    // "{count} {count|resume|resumes}": the word for one and for any other number.
    result = result.replaceAll(new RegExp(`\\{${key}\\|([^|}]*)\\|([^}]*)\\}`, "gu"),
      (_match, one: string, other: string) => Number(value) === 1 ? one : other);
    result = result.replaceAll(`{${key}}`, String(value));
  }
  return result;
}

/** Whole sentences one after another: Chinese needs nothing between them, English a space. */
export function joinSentences(...sentences: readonly string[]): string {
  return sentences.filter(Boolean).join(appLocale.value === "zh-CN" ? "" : " ");
}

/** Several short values on one line, with the comma of the language. */
export function joinWords(words: readonly string[]): string {
  return words.join(appLocale.value === "zh-CN" ? "、" : ", ");
}

export function translateDateRange(source: string): string {
  if (appLocale.value === "zh-CN") return source;
  return source
    .replaceAll("日期待补充", translate("日期待补充"))
    .replaceAll("待补充", translate("待补充"))
    .replaceAll("至今", translate("至今"));
}

export function localizedRecord<Key extends string>(
  source: Record<Key, string>,
): Record<Key, string> {
  return new Proxy(source, {
    get(target, property, receiver) {
      const value = Reflect.get(target, property, receiver);
      return typeof value === "string" ? translate(value) : value;
    },
  });
}

export function setLocale(locale: AppLocale): void {
  appLocale.value = locale;
  runtime?.localStorage?.setItem(STORAGE_KEY, locale);
  if (runtime?.document) runtime.document.documentElement.lang = locale;
}

export function toggleLocale(): void {
  setLocale(appLocale.value === "zh-CN" ? "en-US" : "zh-CN");
}

export function localeCode(): string {
  return appLocale.value;
}

export function initializeLocale(): void {
  if (runtime?.document) runtime.document.documentElement.lang = appLocale.value;
  if (!runtime?.addEventListener || storageListening) return;
  storageListening = true;
  runtime.addEventListener("storage", (event) => {
    if (event.key !== STORAGE_KEY) return;
    if (event.newValue !== "zh-CN" && event.newValue !== "en-US") return;
    appLocale.value = event.newValue;
    if (runtime.document) runtime.document.documentElement.lang = event.newValue;
  });
}
