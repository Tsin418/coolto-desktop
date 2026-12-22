import { canonicalHash } from "../../../agent-task/canonical-hash.js";
import type {
  PreferenceAggregateSignalV1, PreferenceSignalReader,
} from "../../../agent-task/preference-signal-reader.js";
import type { JdReader } from "../../../api/types.js";
import type {
  PreferenceEvidenceReferenceResolverV1, PreferenceEvidenceReferenceV1, PreferenceReaderV1,
  PreferenceValueV1,
} from "../../../preference/types.js";
import type { ApplicationSyncStore } from "../application-library/application-sync-store.js";

const MIN_JOBS = 3;
const DAY = 86_400_000;
const REMOTE = /远程|居家|remote/iu;
const BINDING = { sessionId: "local-applications", turnId: "last-30-days" };

type HabitKey = "job_search.location_priority" | "job_search.work_mode";
interface Choice { applicationId: string; places: string[]; remote: boolean }

/** Habits that show in where the user applied during the last 30 days. Reads local data only. */
export class ApplicationSignalReader implements PreferenceSignalReader {
  readonly #evidence = new Map<string, PreferenceEvidenceReferenceV1>();

  public constructor(
    private readonly applications: Pick<ApplicationSyncStore, "listApplications">,
    private readonly jds: Pick<JdReader, "getJd">,
    private readonly preferences: Pick<PreferenceReaderV1, "listPreferences">,
  ) {}

  public evidenceResolver(): PreferenceEvidenceReferenceResolverV1 {
    return { resolve: (hash) => this.#evidence.get(hash) ?? null };
  }

  public async readAggregateSignals(
    window: { ownerId: string; from: string; to: string },
  ): Promise<PreferenceAggregateSignalV1[]> {
    const choices = await this.#choices(window);
    const known = new Set((await this.preferences.listPreferences()).map(({ key }) => key));
    const signals: PreferenceAggregateSignalV1[] = [];
    const places = new Map<string, Choice[]>();
    for (const choice of choices) {
      for (const place of new Set(choice.places)) places.set(place, [...places.get(place) ?? [], choice]);
    }
    const usual = [...places].filter(([, seen]) => seen.length >= MIN_JOBS)
      .sort(([, left], [, right]) => right.length - left.length).slice(0, 5);
    if (usual.length && !known.has("job_search.location_priority")) {
      signals.push(this.#signal(window, "job_search.location_priority", usual.map(([place]) => place),
        [...new Set(usual.flatMap(([, seen]) => seen))]));
    }
    const remote = choices.filter((choice) => choice.remote);
    if (remote.length >= MIN_JOBS && remote.length * 2 > choices.length && !known.has("job_search.work_mode")) {
      signals.push(this.#signal(window, "job_search.work_mode", "remote", remote));
    }
    return signals;
  }

  /** One entry per job: applying twice for the same job is still one choice. */
  async #choices({ from, to }: { from: string; to: string }): Promise<Choice[]> {
    const { items } = await this.applications.listApplications();
    const byJob = new Map(items
      .filter((item) => item.jdId && item.createdAt >= from && item.createdAt <= to)
      .map((item) => [item.jdId!, item.id]));
    const choices = await Promise.all([...byJob].map(async ([jdId, applicationId]) => {
      const location = await this.jds.getJd(jdId).then((jd) => jd.location ?? "", () => "");
      const parts = location.split(/[、/|;；，\n或]/u).map(cityOf).filter(Boolean);
      return {
        applicationId, remote: REMOTE.test(location), places: parts.filter((part) => !REMOTE.test(part)),
      };
    }));
    return choices.filter(({ places, remote }) => places.length > 0 || remote);
  }

  #signal(
    { ownerId, from, to }: { ownerId: string; from: string; to: string },
    key: HabitKey, proposedValue: PreferenceValueV1, seen: readonly Choice[],
  ): PreferenceAggregateSignalV1 {
    const binding = { ownerId, ...BINDING, actionId: key };
    const eventIds = seen.map(({ applicationId }) => applicationId).slice(0, 32);
    const expiresAt = new Date(Date.parse(to) + 30 * DAY).toISOString();
    const referenceHashes = eventIds.slice(0, 8).map((eventId) => {
      const referenceHash = canonicalHash({ ...binding, eventId });
      this.#evidence.set(referenceHash, { ...binding, eventId, referenceHash, expiresAt });
      return referenceHash;
    });
    return {
      version: 1, ...binding, eventIds, referenceHashes, key, proposedValue, scope: { kind: "global" },
      observationCount: seen.length, observationActionCount: seen.length,
      observationWindow: { from, to }, confidence: seen.length >= 5 ? "strong" : "possible",
      rationaleCode: "repeated_selection_pattern", createdAt: to, expiresAt,
    };
  }
}

/** "上海市浦东新区", "上海·徐汇" and "上海-徐汇" are all 上海; "Shanghai, China" is Shanghai. */
function cityOf(part: string): string {
  return part.trim().replace(/[·・（(,].*$/u, "").replace(/(?<=\p{Script=Han})\s*[-—].*$/u, "")
    .replace(/^(\p{Script=Han}{2,}?)市.*$/u, "$1").trim();
}

const readers = new WeakMap<object, ApplicationSignalReader>();

/** One reader per signed-in store: a suggestion is rejected with the evidence it was listed with. */
export function applicationSignals(services: {
  applications: ApplicationSyncStore; jds: Pick<JdReader, "getJd">; preferences: PreferenceReaderV1;
}): ApplicationSignalReader {
  let reader = readers.get(services.applications);
  if (!reader) {
    reader = new ApplicationSignalReader(services.applications, services.jds, services.preferences);
    readers.set(services.applications, reader);
  }
  return reader;
}
