import type { DesktopApi, ProfileChangeSet, ProfileContactView, ProfileWriteProposal } from "@desktop/types";
import { applyProfileExtras } from "../../../../profile/profile-extras.js";
import { loadQaState, saveQaState, type QaPersistedState } from "./qa-store.js";

const now = () => new Date().toISOString();

export function createPhase2QaApi(): DesktopApi {
  const state: QaPersistedState = loadQaState();
  const profileProposals = new Map<string, ProfileWriteProposal>();

  function persist(): void { saveQaState(state); }

  function mergeProfile(changes: ProfileChangeSet): ProfileContactView {
    const next = {
      ...state.profile, ...changes, updatedAt: now(),
      entityVersion: (state.profile.entityVersion ?? 1) + 1,
    } as ProfileContactView;
    applyProfileExtras(next, changes);
    return next;
  }

  const api = {
    profile: {
      get: async () => structuredClone(state.profile),
      prepareUpdate: async (changes: ProfileChangeSet) => {
        const proposal: ProfileWriteProposal = {
          id: crypto.randomUUID(), kind: "manual",
          current: structuredClone(state.profile) as ProfileWriteProposal["current"],
          next: mergeProfile(changes) as ProfileWriteProposal["next"],
          syncStatus: state.profile.syncStatus, preparedAt: now(),
        };
        profileProposals.set(proposal.id, proposal);
        return proposal;
      },
      prepareReapply: async (changes: ProfileChangeSet) => api.profile.prepareUpdate(changes),
      prepareAcceptServer: async () => ({
        id: crypto.randomUUID(), kind: "accept_server",
        current: structuredClone(state.profile) as ProfileWriteProposal["current"],
        next: null, syncStatus: "conflict", preparedAt: now(),
      }),
      executeProposal: async (id: string) => {
        const proposal = profileProposals.get(id);
        if (!proposal?.next) throw new Error("missing profile proposal");
        state.profile = { ...proposal.next, syncStatus: "pending" } as ProfileContactView;
        persist();
        profileProposals.delete(id);
        return structuredClone(proposal.next);
      },
    },
    experiences: { search: async () => ({ items: [] }) },
    shell: { openExternal: async () => undefined },
    mailConnections: {
      providers: async () => [],
      list: async () => [],
      connect: async () => { throw new Error("qa"); },
      disconnect: async () => ({ provider: "gmail" as const, accessRevoked: true }),
      cancelConnect: async () => undefined,
    },
    calendar: { status: async () => ({ supported: false, permission: "denied" as const }) },
  } as unknown as DesktopApi;

  return api;
}
