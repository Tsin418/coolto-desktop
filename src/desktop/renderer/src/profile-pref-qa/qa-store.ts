import type { ProfileContactView } from "@desktop/types";

const STORAGE_KEY = "coolto-phase2-ui-qa-v1";

export type QaPersistedState = {
  profile: ProfileContactView;
};

function defaultProfile(): ProfileContactView {
  const now = "2026-09-11T00:00:00.000Z";
  return {
    fullName: "QA 用户", phone: "+852 9123 4567", contactEmail: "qa@example.test",
    location: "香港", linkedinUrl: null, githubUrl: null, personalWebsite: null, email: null,
    currentTitle: "工程师", currentCompany: "Coolto", yearsOfExperience: 3,
    careerStage: "mid_career", careerTargets: [], targetRoles: [], targetIndustries: [],
    targetLocations: [], preferredLanguage: "zh-CN", resumeStyle: "standard",
    entityVersion: 1, updatedAt: now, syncStatus: "clean",
  };
}

export function loadQaState(): QaPersistedState {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return { profile: defaultProfile() };
    return JSON.parse(raw) as QaPersistedState;
  } catch {
    return { profile: defaultProfile() };
  }
}

export function saveQaState(state: QaPersistedState): void {
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}
