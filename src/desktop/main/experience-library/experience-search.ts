import type {
  ExperienceDetail,
  ExperienceSearchOptions,
} from "../../../api/types.js";
import { stripMaterialMarkers } from "../../../experience/material-content.js";
import {
  compareKeysetDesc,
  encodeKeysetCursor,
  keysetCursorStart,
} from "../sync/keyset-cursor.js";

export function filterExperiences(
  all: ExperienceDetail[],
  options: ExperienceSearchOptions,
): { items: ExperienceDetail[]; nextCursor: string | null } {
  const query = normalize(options.q ?? "");
  const wantedTags = (options.tags ?? []).map(normalize).filter(Boolean);
  const status = options.status ?? "active";
  const filtered = all.filter((experience) => {
    if (experience.status !== status) return false;
    if (options.category && experience.category !== options.category) return false;
    if (query && !searchText(experience).includes(query)) return false;
    const tags = new Set(experience.tags.map(normalize));
    return wantedTags.every((tag) => tags.has(tag));
  });
  const sorted = filtered.sort(compareKeysetDesc);
  const start = keysetCursorStart(options.cursor, sorted);
  const limit = clampLimit(options.limit);
  const page = sorted.slice(start, start + limit);
  const last = page[page.length - 1];
  const nextCursor = start + limit < sorted.length && last
    ? encodeKeysetCursor(last)
    : null;
  return { items: page, nextCursor };
}

function searchText(experience: ExperienceDetail): string {
  return [
    experience.title,
    experience.organization,
    experience.role,
    experience.location,
    ...experience.tags,
    stripMaterialMarkers(experience.currentRevision?.content ?? ""),
  ].filter((value): value is string => typeof value === "string")
    .map(normalize)
    .join(" ");
}

function normalize(value: string): string {
  return value.normalize("NFKC").trim().toLowerCase();
}

function clampLimit(limit: number | undefined): number {
  if (limit === undefined || !Number.isFinite(limit) || limit < 1) return 100;
  return Math.min(limit, 500);
}
