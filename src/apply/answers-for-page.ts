/** "Why us?" for one company must not be pasted into the form of another. */
export function answersForPage<T extends { expired?: true; siteScope?: string[] }>(
  answers: readonly T[], url: string | null,
): T[] {
  const host = URL.canParse(url ?? "") ? new URL(url!).hostname : "";
  return answers.filter(({ expired, siteScope }) => !expired &&
    (!siteScope?.length || siteScope.some((site) => host === site || host.endsWith(`.${site}`))));
}
