export const CATALOGUE_ASSET_PREFIX = "/assets/packs/";

export function isCatalogueAssetUrl(url: string | null | undefined): url is string {
  return typeof url === "string" && url.startsWith(CATALOGUE_ASSET_PREFIX);
}

/** Image catalogue deja redimensionnee pour l'impression. */
export function cataloguePrintUrl(imageUrl: string): string {
  return `/api/teacher/catalogue-print?src=${encodeURIComponent(imageUrl)}`;
}
