import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { getRequestSession } from "@/lib/auth/request-session";
import { AVATAR_CODES, normalizeAvatarCode } from "@/lib/avatar";
import { prisma } from "@/lib/db";
import { mapApiAgeGroupToDb, mapDbAgeGroupToApi, parseIdToBigInt } from "@/lib/student-profiles";
import { API_JSON_MAX_BYTES, readJsonOrNull } from "@/lib/http/body-size";

const updateProfileSchema = z.object({
  displayName: z.string().trim().min(1).max(80).optional(),
  ageGroup: z.enum(["5_6", "8_9"]).optional(),
  grade: z.enum(["MS", "GS", "CP", "CE1", "CE2"]).nullable().optional(),
  avatarCode: z.enum(AVATAR_CODES).optional(),
}).refine(
  (value) => value.displayName !== undefined
    || value.ageGroup !== undefined
    || value.grade !== undefined
    || value.avatarCode !== undefined,
  { message: "Aucune modification fournie." },
);

function parseProfileId(rawProfileId: string): bigint | null {
  return parseIdToBigInt(rawProfileId);
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ profileId: string }> },
) {
  const session = await getRequestSession(request);

  if (!session) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }

  const ownerUserId = parseIdToBigInt(session.sub);

  if (!ownerUserId) {
    return NextResponse.json({ error: "Session invalide." }, { status: 401 });
  }

  const params = await context.params;
  const profileId = parseProfileId(params.profileId);

  if (!profileId) {
    return NextResponse.json({ error: "Identifiant profil invalide." }, { status: 400 });
  }

  const parsed = updateProfileSchema.safeParse(await readJsonOrNull(request, API_JSON_MAX_BYTES));

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Données invalides.", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const profile = await prisma.studentProfile.findFirst({
    where: {
      id: profileId,
      ownerUserId,
    },
    select: { id: true, displayName: true, ageGroup: true, grade: true, avatarCode: true },
  });

  if (!profile) {
    return NextResponse.json({ error: "Profil introuvable." }, { status: 404 });
  }

  const updatedProfile = await prisma.studentProfile.update({
    where: { id: profileId },
    data: {
      displayName: parsed.data.displayName ?? profile.displayName,
      avatarCode: normalizeAvatarCode(parsed.data.avatarCode ?? profile.avatarCode),
      ageGroup: parsed.data.ageGroup ? mapApiAgeGroupToDb(parsed.data.ageGroup) : profile.ageGroup,
      grade: parsed.data.grade !== undefined ? parsed.data.grade : profile.grade,
    },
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
    profile: {
      id: updatedProfile.id.toString(),
      displayName: updatedProfile.displayName,
      avatarCode: normalizeAvatarCode(updatedProfile.avatarCode),
      ageGroup: mapDbAgeGroupToApi(updatedProfile.ageGroup),
      grade: updatedProfile.grade,
      createdAt: updatedProfile.createdAt,
    },
  });
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ profileId: string }> },
) {
  const session = await getRequestSession(request);

  if (!session) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }

  const ownerUserId = parseIdToBigInt(session.sub);

  if (!ownerUserId) {
    return NextResponse.json({ error: "Session invalide." }, { status: 401 });
  }

  const params = await context.params;
  const profileId = parseProfileId(params.profileId);

  if (!profileId) {
    return NextResponse.json({ error: "Identifiant profil invalide." }, { status: 400 });
  }

  const profile = await prisma.studentProfile.findFirst({
    where: {
      id: profileId,
      ownerUserId,
    },
    select: {
      id: true,
      displayName: true,
    },
  });

  if (!profile) {
    return NextResponse.json({ error: "Profil introuvable." }, { status: 404 });
  }

  await prisma.studentProfile.delete({
    where: { id: profile.id },
  });

  return NextResponse.json({
    deleted: true,
    profileId: profile.id.toString(),
    displayName: profile.displayName,
  });
}
