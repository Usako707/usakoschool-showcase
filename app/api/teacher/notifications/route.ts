import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { countUnreadNotifications, listNotifications } from "@/lib/teacher-sharing";
import { requireTeacherUser } from "@/lib/teacher-access";

const listQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).optional(),
  unread: z
    .string()
    .transform((value) => value === "1" || value === "true")
    .optional(),
  countOnly: z
    .string()
    .transform((value) => value === "1" || value === "true")
    .optional(),
});

export async function GET(request: NextRequest) {
  const auth = await requireTeacherUser(request);

  if ("error" in auth) {
    return auth.error;
  }

  const parsedQuery = listQuerySchema.safeParse({
    limit: request.nextUrl.searchParams.get("limit") ?? undefined,
    unread: request.nextUrl.searchParams.get("unread") ?? undefined,
    countOnly: request.nextUrl.searchParams.get("countOnly") ?? undefined,
  });

  if (!parsedQuery.success) {
    return NextResponse.json(
      { error: "Filtres invalides.", details: parsedQuery.error.flatten() },
      { status: 400 },
    );
  }

  if (parsedQuery.data.countOnly) {
    const summary = await countUnreadNotifications(auth.userId);
    return NextResponse.json(summary);
  }

  const payload = await listNotifications(auth.userId, {
    limit: parsedQuery.data.limit ?? 50,
    unreadOnly: parsedQuery.data.unread ?? false,
  });

  return NextResponse.json(payload);
}
