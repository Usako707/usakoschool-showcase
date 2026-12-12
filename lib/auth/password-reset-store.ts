import { prisma } from "@/lib/db";
import type { ResetStore } from "@/lib/auth/password-reset";

const DAY_MS = 24 * 60 * 60 * 1000;

export const passwordResetStore: ResetStore = {
  async findUserByEmail(email) {
    return prisma.user.findUnique({ where: { email }, select: { id: true, email: true } });
  },

  async replaceToken({ userId, tokenHash, expiresAt }) {
    await prisma.$transaction([
      // Un seul lien valable par compte : le dernier demande.
      prisma.passwordResetToken.deleteMany({ where: { userId, usedAt: null } }),
      // Menage : jetons expires depuis plus d'un jour.
      prisma.passwordResetToken.deleteMany({
        where: { expiresAt: { lt: new Date(Date.now() - DAY_MS) } },
      }),
      prisma.passwordResetToken.create({ data: { userId, tokenHash, expiresAt } }),
    ]);
  },

  async redeemToken({ tokenHash, passwordHash, now }) {
    return prisma.$transaction(async (tx) => {
      // Marque le jeton comme utilise seulement s'il est encore bon : deux
      // envois en meme temps du meme lien ne peuvent pas passer tous les deux.
      const claimed = await tx.passwordResetToken.updateMany({
        where: { tokenHash, usedAt: null, expiresAt: { gt: now } },
        data: { usedAt: now },
      });
      if (claimed.count !== 1) return null;

      const row = await tx.passwordResetToken.findUnique({
        where: { tokenHash },
        select: { id: true, userId: true },
      });
      if (!row) return null;

      await tx.user.update({
        where: { id: row.userId },
        data: { passwordHash, sessionVersion: { increment: 1 } },
      });
      await tx.passwordResetToken.deleteMany({
        where: { userId: row.userId, id: { not: row.id } },
      });
      return { userId: row.userId };
    });
  },
};
