import { onBeforeUnmount, type Ref } from "vue";

const left = new Map<string, unknown[]>();

/**
 * A card waits while the user looks something up on another page or in another chat. What was typed
 * and ticked on it is still there afterwards. Call it after the fields have their first values.
 */
export function keepCardInput(cardId: () => string, fields: Ref[]): void {
  const values = left.get(cardId());
  left.delete(cardId());
  if (values) fields.forEach((field, index) => { field.value = values[index]; });
  onBeforeUnmount(() => left.set(cardId(), fields.map((field) => field.value)));
}
