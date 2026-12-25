import { appLocale } from "../i18n/locale.js";

/** Somebody who reads English looks abroad first; in Chinese the order stays as it is. */
export function overseasFirst<T>(list: readonly T[], overseas: (item: T) => boolean): readonly T[] {
  return appLocale.value === "en-US" ? [...list].sort((left, right) => Number(overseas(right)) - Number(overseas(left))) : list;
}
