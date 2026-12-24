import { computed, ref } from "vue";

import type { DesktopApi, ExperienceSummary } from "@desktop/types";
import { experienceDateRange } from "../../../../experience/timeline-labels";
import { filterExperienceCatalog, groupExperienceTimeline } from "../../../../experience/timeline-model";
import { ipcErrorText } from "../app/ipc-error-text";
import { translate, translateDateRange } from "../i18n/locale";

export type ExperienceCatalogApi = Pick<DesktopApi["experiences"], "search">;

/** The experiences a material can be linked to, and the titles of those it is linked to. */
export function useMaterialExperiences(api: () => ExperienceCatalogApi | undefined) {
  const active = ref<ExperienceSummary[]>([]);
  const archived = ref<ExperienceSummary[]>([]);
  const loaded = ref(false);
  const error = ref<string>();
  const known = computed(() => new Map([...active.value, ...archived.value].map((item) => [item.id, item])));

  async function load(): Promise<void> {
    const source = api();
    if (!source) return;
    try {
      const [current, old] = await Promise.all([
        source.search({ status: "active", limit: 500 }),
        source.search({ status: "archived", limit: 500 }),
      ]);
      active.value = current.items;
      archived.value = old.items;
      loaded.value = true;
      error.value = undefined;
    } catch (cause) {
      error.value = ipcErrorText(cause, "我的经历加载失败");
    }
  }

  function title(experienceId: string): string {
    if (!loaded.value) return translate("正在读取经历…");
    return known.value.get(experienceId)?.title ?? translate("已删除的经历");
  }

  function dates(experienceId: string): string {
    const experience = known.value.get(experienceId);
    return experience ? experienceDates(experience) : "";
  }

  return { active, dates, error, load, loaded, title };
}

export type MaterialExperiences = ReturnType<typeof useMaterialExperiences>;

export function experienceDates(experience: ExperienceSummary): string {
  return translateDateRange(experienceDateRange(experience));
}

/** In the order of the experience library, without those already linked. */
export function linkableExperiences(
  catalog: readonly ExperienceSummary[],
  linkedIds: readonly string[],
  query: string,
): ExperienceSummary[] {
  const open = catalog.filter((item) => !linkedIds.includes(item.id));
  return groupExperienceTimeline(filterExperienceCatalog(open, { query, category: "", tags: [] }))
    .flatMap((group) => group.items);
}
