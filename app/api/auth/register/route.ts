import bcrypt from "bcryptjs";
import { NextRequest, NextResponse } from "next/server";

import { setAuthCookie } from "@/lib/auth/cookies";
import { registerSchema } from "@/lib/auth/schemas";
import { createSessionToken } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { sendEmailVerificationCode } from "@/lib/email-verification";
import { getForumClientIp } from "@/lib/forum";
import { assertEmailDomainQuota, checkRateLimit, recordRateLimit } from "@/lib/rate-limit";
import { API_JSON_MAX_BYTES, readJsonOrNull } from "@/lib/http/body-size";

export async function POST(request: NextRequest) {
  const parsed = registerSchema.safeParse(await readJsonOrNull(request, API_JSON_MAX_BYTES));

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Données invalides.", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const { email, password, firstName, lastName, role } = parsed.data;
  const normalizedEmail = email.toLowerCase().trim();
  const ipAddress = getForumClientIp(request);
  const quota = await checkRateLimit({ action: "register", ipAddress });

  if (!quota.ok) {
    return NextResponse.json({ error: quota.error }, { status: quota.status });
  }

  const domainQuota = await assertEmailDomainQuota(normalizedEmail);

  if (domainQuota) {
    return NextResponse.json({ error: domainQuota.error }, { status: domainQuota.status });
  }

  const existingUser = await prisma.user.findUnique({
    where: { email: normalizedEmail },
  });

  if (existingUser) {
    await recordRateLimit(prisma, { action: "register", ipAddress });
    return NextResponse.json({ error: "Cet email est déjà utilisé." }, { status: 409 });
  }

  const passwordHash = await bcrypt.hash(password, 12);

  const user = await prisma.$transaction(async (tx) => {
    const created = await tx.user.create({
      data: {
        email: normalizedEmail,
        passwordHash,
        firstName,
        lastName,
        role,
      },
    });

    await recordRateLimit(tx, { action: "register", ipAddress, userId: created.id });
    return created;
  });

  const token = await createSessionToken({
    sub: user.id.toString(),
    email: user.email,
    role: user.role,
  });

  // Le code part tout seul à l'inscription. Un échec d'envoi ne doit pas
  // bloquer la création du compte : on pourra le renvoyer depuis Mes achats.
  let emailSent = false;
  try {
    const result = await sendEmailVerificationCode({
      userId: user.id,
      ipAddress,
    });
    if ("sent" in result && result.sent) {
      emailSent = true;
    } else if ("error" in result) {
      console.error("Envoi du code de confirmation après inscription :", result.error);
    }
  } catch (error) {
    console.error("Envoi du code de confirmation après inscription :", error);
  }

  const response = NextResponse.json(
    {
      user: {
        id: user.id.toString(),
        email: user.email,
        role: user.role,
      },
      emailSent,
    },
    { status: 201 },
  );

  setAuthCookie(response, token);
  return response;
}
