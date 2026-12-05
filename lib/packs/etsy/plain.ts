const LONG_DASH = ["\u2014", "\u2013"];

export function assertNoLongDash(value: string, label: string): string {
  for (const mark of LONG_DASH) {
    if (value.includes(mark)) {
      throw new Error(`${label} contient un tiret long.`);
    }
  }
  return value;
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
