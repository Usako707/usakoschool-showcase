import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { getRequestSession } from "@/lib/auth/request-session";
import { AVATAR_CODES, normalizeAvatarCode } from "@/lib/avatar";
import { prisma } from "@/lib/db";
import { mapApiAgeGroupToDb, mapDbAgeGroupToApi, parseIdToBigInt } from "@/lib/student-profiles";
import { API_JSON_MAX_BYTES, readJsonOrNull } from "@/lib/http/body-size";

const createProfileSchema = z.object({
  displayName: z.string().trim().min(1).max(80),
  ageGroup: z.enum(["5_6", "8_9"]),
  grade: z.enum(["MS", "GS", "CP", "CE1", "CE2"]).optional(),
  avatarCode: z.enum(AVATAR_CODES).optional(),
});

export async function GET(request: NextRequest) {
  const session = await getRequestSession(request);

  if (!session) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }

  const ownerUserId = parseIdToBigInt(session.sub);

  if (!ownerUserId) {
    return NextResponse.json({ error: "Session invalide." }, { status: 401 });
  }

  const profiles = await prisma.studentProfile.findMany({
    where: { ownerUserId },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      displayName: true,
      avatarCode: true,
      ageGroup: true,
      grade: true,
      createdAt: true,
    },
  });

  return NextResponse.json({
    profiles: profiles.map((profile) => ({
      id: profile.id.toString(),
      displayName: profile.displayName,
      avatarCode: normalizeAvatarCode(profile.avatarCode),
      ageGroup: mapDbAgeGroupToApi(profile.ageGroup),
      grade: profile.grade,
      createdAt: profile.createdAt,
    })),
  });
}

export async function POST(request: NextRequest) {
  const session = await getRequestSession(request);

  if (!session) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }

  const ownerUserId = parseIdToBigInt(session.sub);

  if (!ownerUserId) {
    return NextResponse.json({ error: "Session invalide." }, { status: 401 });
  }

  const parsed = createProfileSchema.safeParse(await readJsonOrNull(request, API_JSON_MAX_BYTES));

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Données invalides.", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const profile = await prisma.studentProfile.create({
    data: {
      ownerUserId,
      displayName: parsed.data.displayName,
      avatarCode: normalizeAvatarCode(parsed.data.avatarCode),
      ageGroup: mapApiAgeGroupToDb(parsed.data.ageGroup),
      grade: parsed.data.grade ?? null,
    },
  });

  return NextResponse.json(
    {
      profile: {
        id: profile.id.toString(),
        displayName: profile.displayName,
        avatarCode: normalizeAvatarCode(profile.avatarCode),
        ageGroup: mapDbAgeGroupToApi(profile.ageGroup),
        grade: profile.grade,
      },
    },
    { status: 201 },
  );
}
