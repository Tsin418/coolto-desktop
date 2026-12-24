const PAGE = 500;

interface Page<T> { items: T[]; nextCursor?: string | null }
export interface ApplicationPages<T> {
  listApplications(options: { query?: string; cursor?: string; limit: number }): Promise<Page<T>>;
}

/** Every saved application: news often comes for the oldest ones of a long list. */
export function savedApplications<T>(source: ApplicationPages<T>, query?: string): Promise<T[]> {
  return everyItem((page) => source.listApplications({ ...query ? { query } : {}, ...page }));
}

export async function everyItem<T>(read: (page: { cursor?: string; limit: number }) => Promise<Page<T>>): Promise<T[]> {
  const items: T[] = [];
  let cursor: string | null | undefined;
  do {
    const page = await read({ ...cursor ? { cursor } : {}, limit: PAGE });
    items.push(...page.items);
    // A list that changes while it is read must not start over for ever.
    cursor = page.items.length > 0 && page.nextCursor !== cursor ? page.nextCursor : null;
  } while (cursor);
  return items;
}
