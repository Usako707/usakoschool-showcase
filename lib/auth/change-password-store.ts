import { prisma } from "@/lib/db";
import type { ChangePasswordStore } from "@/lib/auth/change-password";

export const changePasswordStore: ChangePasswordStore = {
  async getPasswordHash(userId) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { passwordHash: true },
    });
    return user?.passwordHash ?? null;
  },

  async setPassword(userId, passwordHash) {
    const user = await prisma.user.update({
      where: { id: userId },
      data: { passwordHash, sessionVersion: { increment: 1 } },
      select: { sessionVersion: true },
    });
    return user.sessionVersion;
  },
};
