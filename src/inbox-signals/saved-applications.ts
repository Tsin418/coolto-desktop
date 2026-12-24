const PAGE = 500;

export interface ApplicationPages<T> {
  listApplications(options: { query?: string; cursor?: string; limit: number }):
  Promise<{ items: T[]; nextCursor?: string | null }>;
}

/** Every saved application: news often comes for the oldest ones of a long list. */
export async function savedApplications<T>(source: ApplicationPages<T>, query?: string): Promise<T[]> {
  const items: T[] = [];
  let cursor: string | null | undefined;
  do {
    const page = await source.listApplications({ ...query ? { query } : {}, ...cursor ? { cursor } : {}, limit: PAGE });
    items.push(...page.items);
    // A list that changes while it is read must not start over for ever.
    cursor = page.items.length > 0 && page.nextCursor !== cursor ? page.nextCursor : null;
  } while (cursor);
  return items;
}
