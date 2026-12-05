import { NextRequest, NextResponse } from "next/server";

import { getRequestSession } from "@/lib/auth/request-session";
import { siteUrlFromRequest } from "@/lib/http/site-url";
import { isStripeCheckoutEnabled, isStripeConfigured } from "@/lib/payments/stripe";
import {
  findActiveSchoolMembershipForUser,
  findOwnedSchoolSubscription,
} from "@/lib/school/store";
import {
  MAX_SCHOOL_SEATS,
  MIN_SCHOOL_SEATS_WITH_OWNER_PLACE,
  MIN_SCHOOL_SEATS_WITHOUT_OWNER_PLACE,
  SCHOOL_SEAT_AMOUNT_CENTS,
  canUseSchoolSubscription,
  countOccupiedSeats,
  isSchoolSubscriptionActive,
  minSchoolSeats,
  schoolSeatPriceId,
} from "@/lib/school/subscription";
import { parseIdToBigInt } from "@/lib/student-profiles";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const session = await getRequestSession(request);
  if (!session) {
    return NextResponse.json({ error: "Connecte-toi pour accéder à l'offre École." }, { status: 401 });
  }
  if (!canUseSchoolSubscription(session.role)) {
    return NextResponse.json(
      {
        error:
          "L'offre École est réservée aux comptes enseignants (elle n'est pas disponible pour les comptes parents).",
      },
      { status: 403 },
    );
  }
  const userId = parseIdToBigInt(session.sub);
  if (!userId) {
    return NextResponse.json({ error: "Session invalide." }, { status: 401 });
  }

  const base = siteUrlFromRequest(request);
  const [owned, membership] = await Promise.all([
    findOwnedSchoolSubscription(userId),
    findActiveSchoolMembershipForUser(userId),
  ]);

  return NextResponse.json({
    stripeReady: isStripeCheckoutEnabled(),
    hasCustomPriceId: Boolean(schoolSeatPriceId()),
    seatAmountCents: SCHOOL_SEAT_AMOUNT_CENTS,
    minSeats: minSchoolSeats(owned?.ownerTakesSeat ?? true),
    minSeatsWithOwnerPlace: MIN_SCHOOL_SEATS_WITH_OWNER_PLACE,
    minSeatsWithoutOwnerPlace: MIN_SCHOOL_SEATS_WITHOUT_OWNER_PLACE,
    maxSeats: MAX_SCHOOL_SEATS,
    ownedSchool: owned
      ? {
          id: owned.id.toString(),
          schoolName: owned.schoolName,
          seatCount: owned.seatCount,
          occupiedSeats: countOccupiedSeats(owned.members),
          ownerTakesSeat: owned.ownerTakesSeat,
          canTakeOwnerPlace:
            isSchoolSubscriptionActive(owned) &&
            !owned.ownerTakesSeat &&
            owned.seatCount >= MIN_SCHOOL_SEATS_WITH_OWNER_PLACE &&
            countOccupiedSeats(owned.members) < owned.seatCount,
          canReleaseOwnerPlace: isSchoolSubscriptionActive(owned) && owned.ownerTakesSeat,
          status: owned.status,
          active: isSchoolSubscriptionActive(owned),
          currentPeriodEnd: owned.currentPeriodEnd?.toISOString() ?? null,
          canManageBilling: Boolean(owned.stripeCustomerId) && isStripeConfigured(),
          inviteUrl: owned.inviteCode
            ? `${base}/teacher/ecole/rejoindre?code=${owned.inviteCode}`
            : null,
          members: owned.members
            .filter((member) => member.status === "active" || member.status === "pending")
            .map((member) => ({
            id: member.id.toString(),
            role: member.role,
            status: member.status,
            email: member.user?.email ?? member.invitedEmail ?? null,
            name: member.user
              ? [member.user.firstName, member.user.lastName].filter(Boolean).join(" ") ||
                member.user.email
              : null,
            inviteUrl:
              member.status === "pending" && member.inviteToken
                ? `${base}/teacher/ecole/rejoindre?token=${member.inviteToken}`
                : null,
            joinedAt: member.joinedAt?.toISOString() ?? null,
            createdAt: member.createdAt.toISOString(),
          })),
        }
      : null,
    memberSchool:
      membership && membership.role !== "owner"
        ? {
            id: membership.school.id.toString(),
            schoolName: membership.school.schoolName,
            ownerName:
              [membership.school.owner.firstName, membership.school.owner.lastName]
                .filter(Boolean)
                .join(" ") || membership.school.owner.email,
            status: membership.school.status,
            currentPeriodEnd: membership.school.currentPeriodEnd?.toISOString() ?? null,
            joinedAt: membership.joinedAt?.toISOString() ?? null,
          }
        : null,
  });
}
