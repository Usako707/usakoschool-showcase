const DESKTOP_MEDIA_QUERY = "(min-width: 1024px)";

export function resolvePageSizePreference(
  storageKey: string,
  options: readonly number[],
  mobileDefault: number,
  desktopDefault: number,
) {
  if (typeof window === "undefined") {
    return mobileDefault;
  }

  const storedValue = window.localStorage.getItem(storageKey);

  if (storedValue) {
    const parsed = Number(storedValue);

    if (Number.isInteger(parsed) && options.includes(parsed)) {
      return parsed;
    }
  }

  const fallback = window.matchMedia(DESKTOP_MEDIA_QUERY).matches ? desktopDefault : mobileDefault;
  return options.includes(fallback) ? fallback : mobileDefault;
}

export function persistPageSizePreference(storageKey: string, pageSize: number) {
  if (typeof window === "undefined") {
    return;
  }

  window.localStorage.setItem(storageKey, String(pageSize));
}
