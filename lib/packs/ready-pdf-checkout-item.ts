import type { NextRequest } from "next/server";

import { getRequestSession } from "@/lib/auth/request-session";
import type { CheckoutItem } from "@/lib/payments/stripe";
import { findGroupBundleOfferBySlug } from "@/lib/packs/ready-pdf-pack-group-store";
import { findVisibleReadyPdfPackBySlug } from "@/lib/packs/ready-pdf-pack-store";
import { listOwnedPacksForAccount } from "@/lib/packs/ready-pdf-purchase-store";
import { buyerBundlePrice, formatBundlePackIds, ownsPack } from "@/lib/packs/ready-pdf-purchases";
import { isPackPurchasable } from "@/lib/packs/ready-pdf-packs";

// Ce que la cliente achète, calculé côté serveur à partir du slug du pack ou
// du groupe. Partagé par la page Stripe Checkout (redirection) et par le
// formulaire de carte intégré : mêmes règles, même prix.
// - Un pack déjà acheté (seul ou dans un lot) ne se rachète pas.
// - Le lot déduit les packs du groupe déjà achetés, et disparaît si tout est acquis.

export type CheckoutRecap = {
  title: string;
  description: string;
  amountCents: number;
  // Prix du lot avant déduction des packs déjà achetés (null pour un pack seul).
  fullPriceCents: number | null;
  levels: string[];
  bundle: boolean;
};

export type ResolvedCheckout =
  | {
      ok: true;
      item: CheckoutItem;
      // Packs débloqués par cet achat (un seul pour un pack, ceux du lot sinon).
      packIds: string[];
      recap: CheckoutRecap;
      buyer: { sub: string; email: string } | null;
    }
  | { ok: false; reason: "indisponible" | "deja" | "erreur" };

// Packs déjà achetés par la cliente connectée, null si la base ne répond pas
// (on ne lance alors pas de paiement, pour ne rien facturer deux fois).
async function ownedPacksOf(buyer: { sub: string; email: string }) {
  try {
    return await listOwnedPacksForAccount(buyer.sub, buyer.email);
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Lecture des achats impossible");
    return null;
  }
}

export async function resolveCheckoutItem(
  request: NextRequest,
  input: { slug?: string; groupSlug?: string },
): Promise<ResolvedCheckout> {
  if (input.groupSlug) return resolveBundle(request, input.groupSlug);
  const slug = input.slug ?? "";
  const pack = slug ? await findVisibleReadyPdfPackBySlug(slug).catch(() => null) : null;
  if (!pack || !isPackPurchasable(pack) || pack.priceCents === null) {
    return { ok: false, reason: "indisponible" };
  }

  const buyer = await getRequestSession(request);
  if (buyer) {
    const owned = await ownedPacksOf(buyer);
    if (!owned) return { ok: false, reason: "erreur" };
    if (ownsPack(owned, pack.id)) return { ok: false, reason: "deja" };
  }

  const name = `${pack.title} (${pack.level})`;
  return {
    ok: true,
    buyer: buyer ? { sub: buyer.sub, email: buyer.email } : null,
    packIds: [pack.id],
    item: {
      slug: pack.slug,
      name,
      description: pack.description,
      amountCents: pack.priceCents,
      customerEmail: buyer?.email ?? null,
      clientReferenceId: buyer?.sub ?? null,
    },
    recap: {
      title: name,
      description: pack.description,
      amountCents: pack.priceCents,
      fullPriceCents: null,
      levels: [pack.level.trim()],
      bundle: false,
    },
  };
}

// Lot de tous les niveaux : prix réglé sur le groupe, packs figés dans le paiement.
// Le prix est recalculé ici (jamais repris du navigateur) : les packs du groupe
// déjà achetés par la cliente connectée sont déduits et ne sont pas refacturés.
async function resolveBundle(request: NextRequest, groupSlug: string): Promise<ResolvedCheckout> {
  const found = await findGroupBundleOfferBySlug(groupSlug).catch(() => null);
  if (!found) return { ok: false, reason: "indisponible" };
  const { group, offer } = found;
  const buyer = await getRequestSession(request);
  const owned = buyer ? await ownedPacksOf(buyer) : null;
  if (buyer && !owned) return { ok: false, reason: "erreur" };
  const price = buyerBundlePrice({
    bundlePriceCents: offer.priceCents,
    packs: offer.packs,
    owned,
  });
  if (price.kind === "all-owned") return { ok: false, reason: "deja" };
  const packs = offer.packs.filter((pack) => price.remainingPackIds.includes(pack.id));
  const levels = packs.map((pack) => pack.level.trim());
  const name = `${group.title} (${offer.label})`;
  const description =
    price.ownedPackIds.length > 0
      ? `Fin du lot, ${packs.length} pack${packs.length > 1 ? "s" : ""} PDF : ${levels.join(", ")}. Les packs déjà achetés sont déduits.`
      : `Lot de ${packs.length} packs PDF : ${levels.join(", ")}.`;
  return {
    ok: true,
    buyer: buyer ? { sub: buyer.sub, email: buyer.email } : null,
    packIds: [...price.remainingPackIds],
    item: {
      groupSlug: group.slug,
      bundlePackIds: formatBundlePackIds(price.remainingPackIds),
      name,
      description,
      amountCents: price.priceCents,
      customerEmail: buyer?.email ?? null,
      clientReferenceId: buyer?.sub ?? null,
    },
    recap: {
      title: name,
      description,
      amountCents: price.priceCents,
      fullPriceCents: price.priceCents !== offer.priceCents ? offer.priceCents : null,
      levels,
      bundle: true,
    },
  };
}
