import { ref, watch } from "vue";

import type { ApplicationRecord } from "@desktop/types";
import { hasApplicationEdits, rebaseApplicationForm } from "./application-edit";
import { applicationFormOf } from "./application-form";

/** The detail panel's edit form: unsaved edits survive a refresh of the same record. */
export function useApplicationEditForm(application: () => ApplicationRecord) {
  const editing = ref(false);
  const form = ref(applicationFormOf(application()));

  watch(application, (next, previous) => {
    const keep = editing.value && next.id === previous.id;
    form.value = keep
      ? rebaseApplicationForm(form.value, previous, next)
      : applicationFormOf(next);
    // A saved form equals its record again, which closes the editor.
    editing.value = keep && hasApplicationEdits(form.value, next);
  });

  function startEditing(): void {
    form.value = applicationFormOf(application());
    editing.value = true;
  }

  return { editing, form, startEditing };
}
