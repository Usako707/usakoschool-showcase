import type { NextRequest } from "next/server";

import { getRequestSession } from "@/lib/auth/request-session";
import { resolveCheckoutItem } from "@/lib/packs/ready-pdf-checkout-item";
import {
  cartItemKey,
  cartTotalCents,
  combineCartLines,
  type CartItemInput,
  type CartLine,
  type CartNote,
} from "@/lib/packs/ready-pdf-cart";

// Panier vérifié par le serveur : chaque ligne passe par les mêmes règles qu'un
// achat seul (resolveCheckoutItem) : pack déjà possédé refusé, lot réduit des
// packs déjà achetés, lot entièrement possédé refusé. Puis un pack déjà compris
// dans un lot du panier est retiré (combineCartLines).

export type ResolvedCart = {
  lines: CartLine[];
  notes: CartNote[];
  totalCents: number;
  buyer: { sub: string; email: string } | null;
  // Erreur de lecture des achats : on ne lance aucun paiement.
  error: boolean;
};

export async function resolveCart(
  request: NextRequest,
  items: readonly CartItemInput[],
): Promise<ResolvedCart> {
  const session = await getRequestSession(request);
  const buyer = session ? { sub: session.sub, email: session.email } : null;
  const lines: CartLine[] = [];
  const notes: CartNote[] = [];
  let error = false;
  for (const item of items) {
    const key = cartItemKey(item);
    const resolved = await resolveCheckoutItem(
      request,
      item.kind === "pack" ? { slug: item.slug } : { groupSlug: item.groupSlug },
    );
    if (!resolved.ok) {
      if (resolved.reason === "erreur") error = true;
      else
        notes.push({
          key,
          reason: resolved.reason,
          message:
            resolved.reason === "deja"
              ? item.kind === "lot"
                ? "Tu as déjà tous les packs de ce lot : ils t'attendent dans Mes achats."
                : "Tu as déjà ce pack : il t'attend dans Mes achats."
              : "Ce pack n'est plus disponible, on l'a retiré du panier.",
        });
      continue;
    }
    lines.push({
      key,
      kind: item.kind,
      slug: item.kind === "pack" ? item.slug : item.groupSlug,
      packIds: resolved.packIds,
      title: resolved.recap.title,
      description: resolved.recap.description,
      levels: resolved.recap.levels,
      amountCents: resolved.recap.amountCents,
      fullPriceCents: resolved.recap.fullPriceCents,
    });
  }
  const combined = combineCartLines(lines);
  return {
    lines: combined.lines,
    notes: [...notes, ...combined.notes],
    totalCents: cartTotalCents(combined.lines),
    buyer,
    error,
  };
}
