import { appendFile } from "node:fs/promises";
import nodemailer from "nodemailer";

import { buildTeacherVerificationMail } from "@/lib/mail-template";

/**
 * In development, without SMTP_HOST, the code is logged and appended to a
 * local file so the flow can be completed. In production, delivery needs
 * SMTP_HOST. The API never returns the code.
 */

const DEV_LOG = "/tmp/usako-verification-codes.log";

export type VerificationMessage = { subject: string; text: string; html?: string };

export async function deliverVerificationCode(
  email: string,
  code: string,
  message?: VerificationMessage,
) {
  const host = process.env.SMTP_HOST?.trim();

  if (!host) {
    if (process.env.NODE_ENV === "production") {
      return {
        ok: false as const,
        error: "L'envoi du code n'est pas disponible pour le moment.",
      };
    }

    const line = `${new Date().toISOString()} ${email} ${code}\n`;
    console.info(`[verification] code for ${email}: ${code}`);
    await appendFile(DEV_LOG, line).catch(() => {});
    return { ok: true as const, delivery: "log" as const };
  }

  try {
    const port = Number.parseInt(process.env.SMTP_PORT || "587", 10);
    const transport = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      auth: process.env.SMTP_USER
        ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS ?? "" }
        : undefined,
    });

    const built = message ?? buildTeacherVerificationMail(code);
    await transport.sendMail({
      from: process.env.SMTP_FROM || "Usako School <noreply@usakoschool.local>",
      to: email,
      subject: built.subject,
      text: built.text,
      html: built.html,
    });

    return { ok: true as const, delivery: "smtp" as const };
  } catch (error) {
    console.error(
      "[verification] smtp failed",
      error instanceof Error ? error.message : String(error),
    );

    if (process.env.NODE_ENV !== "production") {
      await appendFile(DEV_LOG, `${new Date().toISOString()} ${email} ${code}\n`).catch(() => {});
      return { ok: true as const, delivery: "log" as const };
    }

    return {
      ok: false as const,
      error: "L'envoi du code a échoué. Réessaie plus tard.",
    };
  }
}
