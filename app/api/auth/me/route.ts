import { NextRequest, NextResponse } from "next/server";

import { getRequestSession } from "@/lib/auth/request-session";
import { prisma } from "@/lib/db";
import { accountIsVerified } from "@/lib/teacher-verification";
import { hasEffectivePremium } from "@/lib/premium/store";
import { parseIdToBigInt } from "@/lib/student-profiles";

export async function GET(request: NextRequest) {
  // Jeton signé + confirmé en base (compte existant, session non révoquée).
  const session = await getRequestSession(request);

  if (!session) {
    return NextResponse.json({ user: null }, { status: 200 });
  }

  const userId = parseIdToBigInt(session.sub);
  const user = userId
    ? await prisma.user.findUnique({
        where: { id: userId },
        select: {
          verifiedAt: true,
          role: true,
          verificationMethod: true,
          pendingProofSubmittedAt: true,
          stripeCustomerId: true,
          stripeSubscriptionId: true,
          premiumStatus: true,
          premiumCurrentPeriodEnd: true,
        },
      })
    : null;

  if (!user) {
    return NextResponse.json({ user: null }, { status: 200 });
  }

  return NextResponse.json({
    user: {
      id: session.sub,
      email: session.email,
      role: session.role,
      verified: accountIsVerified(user),
      verificationMethod: user.verificationMethod,
      proofPending: user.verifiedAt == null && user.pendingProofSubmittedAt != null,
      premium: userId ? await hasEffectivePremium(userId, user) : false,
    },
  });
}
