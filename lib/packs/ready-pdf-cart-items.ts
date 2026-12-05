// Références du panier (pack ou lot) : sans dépendance serveur, partagées
// par le navigateur (localStorage) et les routes API.

export const MAX_CART_ITEMS = 20;
const SLUG = /^[a-z0-9][a-z0-9-]{0,120}$/;

export type CartItemInput = { kind: "pack"; slug: string } | { kind: "lot"; groupSlug: string };

export function cartItemKey(item: CartItemInput): string {
  return item.kind === "pack" ? `pack:${item.slug}` : `lot:${item.groupSlug}`;
}

// Liste envoyée par le navigateur : formats inconnus ignorés, doublons retirés.
export function parseCartItems(raw: unknown): CartItemInput[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const items: CartItemInput[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const value = entry as { kind?: unknown; slug?: unknown; groupSlug?: unknown };
    let item: CartItemInput | null = null;
    if (value.kind === "pack" && typeof value.slug === "string" && SLUG.test(value.slug)) {
      item = { kind: "pack", slug: value.slug };
    } else if (
      value.kind === "lot" &&
      typeof value.groupSlug === "string" &&
      SLUG.test(value.groupSlug)
    ) {
      item = { kind: "lot", groupSlug: value.groupSlug };
    }
    if (!item) continue;
    const key = cartItemKey(item);
    if (seen.has(key)) continue;
    seen.add(key);
    items.push(item);
    if (items.length >= MAX_CART_ITEMS) break;
  }
  return items;
}
