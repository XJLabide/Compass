/** Open a date field's own picker from a click or key press on the field. */
export function openPicker(input: HTMLInputElement) {
  try {
    input.showPicker();
  } catch {
    // Unsupported or not allowed: the browser's own tap or typing still works.
  }
}
