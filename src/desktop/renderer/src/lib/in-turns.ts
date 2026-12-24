/** Works through a list a few items at a time until it is done or somebody stops it. */
export async function inTurns<T>(
  items: readonly T[], atOnce: number, stopped: () => boolean, one: (item: T) => Promise<void>,
): Promise<T[]> {
  const waiting = [...items];
  const next = async (): Promise<void> => {
    while (waiting.length && !stopped()) await one(waiting.shift()!);
  };
  await Promise.all(Array.from({ length: atOnce }, next));
  return waiting;
}
