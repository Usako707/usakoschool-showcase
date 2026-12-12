import { appendFile } from "node:fs/promises";
import nodemailer from "nodemailer";

// Envoi d'e-mails transactionnels (même configuration SMTP que la vérification).
// Sans SMTP_HOST, le développement écrit le message dans un fichier local.

const DEV_LOG = "/tmp/usako-mail.log";

export type MailMessage = {
  to: string;
  subject: string;
  text: string;
  html?: string;
};

export async function deliverMail(
  message: MailMessage,
): Promise<{ ok: true; delivery: "smtp" | "log" } | { ok: false; error: string }> {
  const host = process.env.SMTP_HOST?.trim();

  if (!host) {
    if (process.env.NODE_ENV === "production") {
      return {
        ok: false,
        error: "L'envoi d'e-mail n'est pas disponible pour le moment.",
      };
    }
    await appendFile(
      DEV_LOG,
      `${new Date().toISOString()} ${message.to} ${message.subject}\n${message.text}\n---\n`,
    ).catch(() => undefined);
    return { ok: true, delivery: "log" };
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
    await transport.sendMail({
      from: process.env.SMTP_FROM || "Usako School <noreply@usakoschool.local>",
      to: message.to,
      subject: message.subject,
      text: message.text,
      html: message.html,
    });
    return { ok: true, delivery: "smtp" };
  } catch (error) {
    console.error("[mail] smtp failed", error instanceof Error ? error.message : String(error));
    if (process.env.NODE_ENV !== "production") {
      await appendFile(
        DEV_LOG,
        `${new Date().toISOString()} ${message.to} ${message.subject}\n${message.text}\n---\n`,
      ).catch(() => undefined);
      return { ok: true, delivery: "log" };
    }
    return { ok: false, error: "L'envoi d'e-mail a échoué. Réessaie plus tard." };
  }
}
