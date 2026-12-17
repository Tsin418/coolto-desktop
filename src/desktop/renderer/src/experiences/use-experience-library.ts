import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";

import type {
  ExperienceCategory,
  ExperienceDetail,
  ExperienceSummary,
} from "@desktop/types";
import { desktopApi } from "../lib/desktop-api";
import { localeCode, translate } from "../i18n/locale";
import {
  filterExperienceCatalog,
  groupExperienceTimeline,
} from "../../../../experience/timeline-model.js";
import {
  mergeFocusedExperiences,
  nextFocusedExperienceId,
  uniqueExperienceIds,
} from "./experience-import-focus";
import { useHeldSyncReload } from "./use-held-sync-reload";

export function useExperienceLibrary(options: {
  /** True while a page reload would tear down unsaved work (an open editor). */
  holdReload?: () => boolean;
} = {}) {
  const catalog = ref<ExperienceSummary[]>([]);
  const query = ref("");
  const category = ref<ExperienceCategory | "">("");
  const status = ref<"active" | "archived">("active");
  const tags = ref<string[]>([]);
  const selectedId = ref<string>();
  const selected = ref<ExperienceDetail>();
  const detailOpen = ref(false);
  const loading = ref(false);
  const detailLoading = ref(false);
  const syncing = ref(false);
  const error = ref<string>();
  const focusedItems = ref<ExperienceSummary[]>([]);
  const focusedIds = ref<string[]>([]);
  const focusMissingCount = ref(0);
  const focusLoading = ref(false);
  const focusRequested = ref(false);
  let loadVersion = 0;
  let detailVersion = 0;
  let focusVersion = 0;
  let unsubscribeSync: (() => void) | undefined;

  const focusActive = computed(() => focusRequested.value);
  const visible = computed(() => {
    const filtered = filterExperienceCatalog(catalog.value, {
      query: query.value,
      category: category.value,
      tags: tags.value,
    });
    return focusActive.value
      ? mergeFocusedExperiences(filtered, focusedItems.value)
      : filtered;
  });
  const groups = computed(() => groupExperienceTimeline(visible.value));
  const availableTags = computed(() => {
    const labels = new Map<string, string>();
    for (const experience of catalog.value) {
      for (const tag of experience.tags) {
        const key = tag.normalize("NFKC").trim().toLowerCase();
        if (key && !labels.has(key)) labels.set(key, tag);
      }
    }
    return [...labels.values()].sort((a, b) => a.localeCompare(b, localeCode()));
  });
  const filterCount = computed(
    () => tags.value.length + Number(Boolean(category.value))
      + Number(status.value === "archived"),
  );

  async function load(preferredId = selectedId.value): Promise<void> {
    const version = ++loadVersion;
    loading.value = true;
    error.value = undefined;
    // The current list and detail stay on screen until the new results arrive.
    try {
      const result = await desktopApi.experiences.search({
        status: status.value,
        limit: 500,
      });
      if (version !== loadVersion) return;
      const shownId = selectedId.value;
      catalog.value = result.items;
      ensureSelection(preferredId);
      if (shownId && selectedId.value === shownId) void loadDetail(shownId, false, true);
    } catch (cause) {
      if (version === loadVersion) error.value = translate(messageOf(cause, "经历仓库加载失败"));
    } finally {
      if (version === loadVersion) loading.value = false;
    }
  }

  async function select(experienceId: string): Promise<void> {
    await loadDetail(experienceId, true);
  }

  async function focusImportedExperiences(experienceIds: string[]): Promise<void> {
    const version = ++focusVersion;
    const requested = uniqueExperienceIds(experienceIds);
    focusRequested.value = true;
    query.value = "";
    category.value = "";
    tags.value = [];
    status.value = "active";
    focusedIds.value = requested;
    focusedItems.value = [];
    focusMissingCount.value = 0;
    focusLoading.value = true;
    const settled = await Promise.allSettled(
      requested.map((id) => desktopApi.experiences.get(id)),
    );
    if (version !== focusVersion) return;
    const details = settled.flatMap((result) =>
      result.status === "fulfilled" && !result.value.deletedAt
        ? [result.value]
        : [],
    );
    const found = new Map(details.map((item) => [item.id, item]));
    focusedItems.value = details;
    focusedIds.value = requested.filter((id) => found.has(id));
    focusMissingCount.value = requested.length - focusedIds.value.length;
    const firstId = focusedIds.value[0];
    if (firstId) {
      selectedId.value = firstId;
      selected.value = found.get(firstId);
      detailOpen.value = true;
    } else {
      selectedId.value = undefined;
      selected.value = undefined;
      detailOpen.value = false;
    }
    focusLoading.value = false;
  }

  function clearImportedFocus(): void {
    focusVersion += 1;
    focusRequested.value = false;
    focusedItems.value = [];
    focusedIds.value = [];
    focusMissingCount.value = 0;
    focusLoading.value = false;
    ensureSelection();
  }

  async function moveImportedFocus(direction: -1 | 1): Promise<void> {
    const nextId = nextFocusedExperienceId(
      focusedIds.value,
      selectedId.value,
      direction,
    );
    if (nextId) await select(nextId);
  }

  async function loadDetail(experienceId: string, open: boolean, quiet = false): Promise<void> {
    const version = ++detailVersion;
    selectedId.value = experienceId;
    if (open) detailOpen.value = true;
    if (!quiet) detailLoading.value = true;
    error.value = undefined;
    try {
      const detail = await desktopApi.experiences.get(experienceId);
      if (version === detailVersion) selected.value = detail;
    } catch (cause) {
      if (version === detailVersion) {
        error.value = translate(messageOf(cause, "经历详情加载失败"));
      }
    } finally {
      if (version === detailVersion) detailLoading.value = false;
    }
  }

  function ensureSelection(preferredId = selectedId.value): void {
    const first = visible.value[0];
    if (!first) {
      selectedId.value = undefined;
      selected.value = undefined;
      return;
    }
    const preferred = visible.value.find((item) => item.id === preferredId);
    if (!visible.value.some((item) => item.id === selectedId.value)) {
      selectedId.value = preferred?.id ?? first.id;
      void loadDetail(selectedId.value, false);
    }
  }

  function toggleTag(tag: string): void {
    tags.value = tags.value.includes(tag)
      ? tags.value.filter((value) => value !== tag)
      : [...tags.value, tag];
  }

  function clearFilters(): void {
    category.value = "";
    status.value = "active";
    tags.value = [];
  }

  watch(status, () => {
    catalog.value = []; // the old list belongs to the other status
    void load();
  });
  watch(
    () => visible.value.map((item) => item.id).join("\u0000"),
    ensureSelection,
  );
  const reloadAfterSync = useHeldSyncReload(
    () => void load(selectedId.value),
    options.holdReload,
  );
  onMounted(() => {
    unsubscribeSync = desktopApi.auth.onSyncCompleted(reloadAfterSync);
    void load();
  });
  onBeforeUnmount(() => unsubscribeSync?.());

  const pendingCount = computed(
    () => catalog.value.filter((item) => item.syncStatus && item.syncStatus !== "clean").length,
  );

  async function syncAll(): Promise<void> {
    if (syncing.value) return;
    syncing.value = true;
    try {
      await desktopApi.auth.syncNow();
      await load(selectedId.value);
    } finally {
      syncing.value = false;
    }
  }

  return {
    availableTags, catalog, category, clearFilters, detailLoading, detailOpen,
    clearImportedFocus, error, filterCount, focusActive, focusLoading,
    focusMissingCount, focusedIds, focusImportedExperiences, groups, load,
    loading, moveImportedFocus, pendingCount, query, select, selected, selectedId,
    status, syncAll, syncing, tags, toggleTag, visible,
  };
}

function messageOf(cause: unknown, fallback: string): string {
  return cause instanceof Error && cause.message ? cause.message : fallback;
}
