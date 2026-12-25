export type DialogSelectOption = {
  value: string;
  label: string;
  disabled?: boolean;
  /** Stays in the list whatever is typed to narrow it, such as "add a new one". */
  always?: boolean;
};

/** The options whose label holds every word that was typed, in any order. */
export function matchingOptions(options: DialogSelectOption[], typed: string): DialogSelectOption[] {
  const words = typed.normalize("NFKC").trim().toLowerCase().split(/\s+/u).filter(Boolean);
  return options.filter(({ label, always }) => always ||
    words.every((word) => label.normalize("NFKC").toLowerCase().includes(word)));
}
