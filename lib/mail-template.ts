import { getSiteUrl } from "@/lib/seo";

// Gabarit HTML + texte des e-mails transactionnels UsakoSchool.
// Compatible clients mail : tableaux, styles inline, police de secours
// si Baloo 2 ou Nunito ne se chargent pas. Tout contenu dynamique est échappé.

const PURPLE = "#8662af";
const PURPLE_DARK = "#6b4d91";
const GOLD = "#f7c948";
const INK = "#1c2857";
const PAGE_BG = "#eef4fb";
const CODE_BG = "#f7fbff";
const MUTED = "#64748b";
const FOOTER_MUTED = "#94a3b8";
const BODY_TEXT = "#334155";
const LINE = "#efe7f8";
const CARD_BORDER = "#e4ecf7";

const LOGO_PATH = "/assets/usako-witch.png";
const CONTACT_EMAIL = "contact@usakoschool.fr";

const FONT_BODY = "Nunito,'Segoe UI',Arial,sans-serif";
const FONT_TITLE = "'Baloo 2',Trebuchet MS,Arial,sans-serif";

export const DEFAULT_MAIL_FOOTER_REASON =
  "Tu reçois ce mail parce que tu as créé un compte sur UsakoSchool.";

export type SchoolMailButton = { type: "button"; label: string; href: string };
export type SchoolMailCode = { type: "code"; code: string };
export type SchoolMailParagraph = { type: "paragraph"; text: string };
export type SchoolMailNote = { type: "note"; text: string };
export type SchoolMailHeading = { type: "heading"; text: string };

export type SchoolMailBlock =
  | SchoolMailParagraph
  | SchoolMailNote
  | SchoolMailHeading
  | SchoolMailButton
  | SchoolMailCode;

export type SchoolMailInput = {
  title: string;
  preheader?: string;
  blocks: SchoolMailBlock[];
  footerReason?: string;
  siteUrl?: string;
};

export type SchoolMailContent = {
  html: string;
  text: string;
};

export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/** Retire retours à la ligne et caractères nuls d'une valeur destinée à un en-tête. */
export function sanitizeHeader(value: string): string {
  return value
    .replace(/[\r\n\u0000]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function isSafeHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function resolveSiteUrl(siteUrl?: string): string {
  const raw = (siteUrl ?? "").trim().replace(/\/$/, "");
  if (raw) {
    try {
      const withProtocol = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
      return new URL(withProtocol).origin;
    } catch {
      // URL invalide : repli sur l'URL publique du site.
    }
  }
  return getSiteUrl();
}

function logoUrl(siteUrl: string): string {
  return `${siteUrl}${LOGO_PATH}`;
}

function hrefAttr(url: string): string | null {
  if (!isSafeHttpUrl(url)) return null;
  return escapeHtml(url);
}

function renderButton(label: string, href: string): string {
  const safeHref = hrefAttr(href);
  if (!safeHref) return "";
  const safeLabel = escapeHtml(label);
  return `
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:0 auto 16px auto;">
                <tr>
                  <td align="center" bgcolor="${PURPLE}" style="background-color:${PURPLE};background:linear-gradient(135deg,${PURPLE},${PURPLE_DARK});border-radius:12px;box-shadow:0 8px 20px rgba(134,98,175,0.35);">
                    <a href="${safeHref}" style="display:inline-block;padding:14px 32px;font-family:${FONT_BODY};font-size:16px;line-height:22px;font-weight:700;color:#ffffff;text-decoration:none;">${safeLabel}</a>
                  </td>
                </tr>
              </table>`;
}

function renderCode(code: string): string {
  const safeCode = escapeHtml(code);
  return `
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:0 0 20px 0;">
                <tr>
                  <td align="center" bgcolor="${CODE_BG}" style="background-color:${CODE_BG};border:2px solid ${PURPLE};border-radius:14px;padding:18px 16px;">
                    <p style="margin:0 0 6px 0;font-family:${FONT_BODY};font-size:12px;font-weight:700;letter-spacing:1px;text-transform:uppercase;color:${PURPLE};">Ton code</p>
                    <p class="email-code" style="margin:0;font-family:${FONT_BODY};font-size:36px;line-height:44px;font-weight:800;letter-spacing:10px;color:${INK};">${safeCode}</p>
                  </td>
                </tr>
              </table>`;
}

function renderParagraph(text: string, bottom = 14): string {
  return `              <p style="margin:0 0 ${bottom}px 0;font-family:${FONT_BODY};font-size:16px;line-height:24px;color:${BODY_TEXT};">${escapeHtml(text)}</p>`;
}

function renderNote(text: string): string {
  return `              <p style="margin:0 0 14px 0;font-family:${FONT_BODY};font-size:14px;line-height:22px;color:${MUTED};">${escapeHtml(text)}</p>`;
}

function renderHeading(text: string): string {
  return `              <p style="margin:8px 0 10px 0;font-family:${FONT_BODY};font-size:16px;line-height:24px;font-weight:800;color:${INK};">${escapeHtml(text)}</p>`;
}

function renderBlocksHtml(blocks: SchoolMailBlock[]): string {
  return blocks
    .map((block) => {
      if (block.type === "paragraph") return renderParagraph(block.text);
      if (block.type === "note") return renderNote(block.text);
      if (block.type === "heading") return renderHeading(block.text);
      if (block.type === "button") return renderButton(block.label, block.href);
      return renderCode(block.code);
    })
    .join("\n");
}

function renderBlocksText(blocks: SchoolMailBlock[]): string {
  const lines: string[] = [];
  for (const block of blocks) {
    if (block.type === "paragraph" || block.type === "note" || block.type === "heading") {
      if (block.text) lines.push(block.text, "");
      continue;
    }
    if (block.type === "button") {
      if (isSafeHttpUrl(block.href)) {
        lines.push(block.label, block.href, "");
      }
      continue;
    }
    lines.push(`Ton code : ${block.code}`, "");
  }
  return lines
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function renderSchoolMail(input: SchoolMailInput): SchoolMailContent {
  const siteUrl = resolveSiteUrl(input.siteUrl);
  const title = input.title;
  const preheader = input.preheader ?? title;
  const footerReason = input.footerReason ?? DEFAULT_MAIL_FOOTER_REASON;
  const logo = logoUrl(siteUrl);
  const safeTitle = escapeHtml(title);
  const safePreheader = escapeHtml(preheader);
  const safeLogo = escapeHtml(logo);
  const safeFooter = escapeHtml(footerReason);
  const safeContact = escapeHtml(CONTACT_EMAIL);

  const html = `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta http-equiv="X-UA-Compatible" content="IE=edge">
  <title>${safeTitle}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Baloo+2:wght@700;800&family=Nunito:wght@400;600;700;800&display=swap" rel="stylesheet">
  <!--[if mso]>
  <noscript>
    <xml>
      <o:OfficeDocumentSettings>
        <o:PixelsPerInch>96</o:PixelsPerInch>
      </o:OfficeDocumentSettings>
    </xml>
  </noscript>
  <style type="text/css">
    table, td, th, a, p, h1, span { font-family: Arial, sans-serif !important; }
  </style>
  <![endif]-->
  <style type="text/css">
    body, table, td, a { -webkit-text-size-adjust: 100%; -ms-text-size-adjust: 100%; }
    table, td { mso-table-lspace: 0pt; mso-table-rspace: 0pt; }
    img { -ms-interpolation-mode: bicubic; border: 0; outline: none; text-decoration: none; }
    @media only screen and (max-width: 620px) {
      .email-wrapper { width: 100% !important; }
      .email-card { width: 100% !important; border-radius: 16px !important; }
      .email-pad { padding-left: 20px !important; padding-right: 20px !important; }
      .email-title { font-size: 24px !important; line-height: 30px !important; }
      .email-code { font-size: 28px !important; letter-spacing: 6px !important; }
    }
  </style>
</head>
<body style="margin:0;padding:0;background-color:${PAGE_BG};font-family:${FONT_BODY};">
  <div style="display:none;font-size:1px;color:${PAGE_BG};line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;">
    ${safePreheader}
  </div>
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color:${PAGE_BG};">
    <tr>
      <td align="center" style="padding:32px 16px;">
        <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="600" class="email-wrapper email-card" style="width:600px;max-width:600px;background-color:#ffffff;border-radius:20px;border:1px solid ${CARD_BORDER};box-shadow:0 10px 30px rgba(29,47,106,0.12);overflow:hidden;">
          <tr>
            <td style="height:8px;line-height:8px;font-size:0;background-color:${PURPLE};background:linear-gradient(90deg,${PURPLE},#a47fcc,${GOLD});" bgcolor="${PURPLE}">&nbsp;</td>
          </tr>
          <tr>
            <td class="email-pad" style="padding:28px 40px 16px 40px;" align="left">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td valign="middle" style="padding-right:12px;">
                    <img src="${safeLogo}" width="64" height="64" alt="Usako School" style="display:block;width:64px;height:64px;border:0;border-radius:50%;">
                  </td>
                  <td valign="middle">
                    <p style="margin:0;font-family:${FONT_BODY};font-size:16px;font-weight:800;color:${INK};line-height:1.2;">Usako School</p>
                    <p style="margin:2px 0 0 0;font-family:${FONT_BODY};font-size:12px;font-weight:600;color:${MUTED};line-height:1.2;">Apprendre en jouant</p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td class="email-pad" style="padding:0 40px;">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">
                <tr>
                  <td style="height:1px;line-height:1px;font-size:0;background-color:${LINE};border:0;">&nbsp;</td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td class="email-pad" style="padding:28px 40px 8px 40px;">
              <h1 class="email-title" style="margin:0 0 16px 0;font-family:${FONT_TITLE};font-size:28px;line-height:34px;font-weight:800;color:${INK};">
                ${safeTitle}
              </h1>
${renderBlocksHtml(input.blocks)}
            </td>
          </tr>
          <tr>
            <td class="email-pad" style="padding:8px 40px 28px 40px;">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">
                <tr>
                  <td style="height:1px;line-height:1px;font-size:0;background-color:${LINE};">&nbsp;</td>
                </tr>
              </table>
              <p style="margin:18px 0 0 0;font-family:${FONT_BODY};font-size:12px;line-height:18px;color:${MUTED};text-align:center;">
                UsakoSchool<br>
                <a href="mailto:${safeContact}" style="color:${PURPLE};text-decoration:none;font-weight:700;">${safeContact}</a>
              </p>
              <p style="margin:10px 0 0 0;font-family:${FONT_BODY};font-size:11px;line-height:16px;color:${FOOTER_MUTED};text-align:center;">
                ${safeFooter}
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
`;

  const text = [
    title,
    "",
    renderBlocksText(input.blocks),
    "",
    "UsakoSchool",
    CONTACT_EMAIL,
    "",
    footerReason,
  ]
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return { html, text };
}

export function buildEmailVerificationMail(
  code: string,
  siteUrl?: string,
): SchoolMailContent & {
  subject: string;
} {
  const content = renderSchoolMail({
    title: "Confirme ton adresse",
    preheader:
      "Voici ton code pour confirmer ton adresse sur UsakoSchool. Il expire dans 15 minutes.",
    siteUrl,
    footerReason: DEFAULT_MAIL_FOOTER_REASON,
    blocks: [
      { type: "paragraph", text: "Bonjour," },
      {
        type: "paragraph",
        text: `Ton code pour confirmer ton adresse est ${code}. Il expire dans 15 minutes.`,
      },
      { type: "code", code },
      {
        type: "note",
        text: "Une fois ton adresse confirmée, tes achats faits sans compte apparaissent dans Mes achats.",
      },
      {
        type: "note",
        text: "Si tu n'as rien demandé, tu peux ignorer ce message.",
      },
    ],
  });
  return { subject: sanitizeHeader("Confirme ton adresse Usako School"), ...content };
}

export function buildTeacherVerificationMail(
  code: string,
  siteUrl?: string,
): SchoolMailContent & {
  subject: string;
} {
  const content = renderSchoolMail({
    title: "Voici ton code de vérification",
    preheader: `Ton code de vérification est ${code}. Il expire dans 15 minutes.`,
    siteUrl,
    footerReason:
      "Tu reçois ce mail parce qu'une vérification d'adresse enseignante a été demandée pour cette adresse.",
    blocks: [
      { type: "paragraph", text: "Bonjour," },
      {
        type: "paragraph",
        text: `Ton code de vérification est ${code}. Il expire dans 15 minutes.`,
      },
      { type: "code", code },
      {
        type: "note",
        text: "Saisis ce code sur le site pour vérifier ton compte enseignant. Si tu n'as rien demandé, ignore simplement ce message.",
      },
    ],
  });
  return { subject: sanitizeHeader("Code de vérification Usako School"), ...content };
}

export function buildResetMail(
  link: string,
  siteUrl?: string,
): SchoolMailContent & { subject: string } {
  let origin = siteUrl;
  if (!origin) {
    try {
      origin = new URL(link).origin;
    } catch {
      origin = undefined;
    }
  }
  const content = renderSchoolMail({
    title: "Choisis un nouveau mot de passe",
    preheader:
      "Choisis un nouveau mot de passe pour ton compte UsakoSchool. Ce lien est valable 1 heure.",
    siteUrl: origin,
    footerReason:
      "Tu reçois ce mail parce qu'une demande de nouveau mot de passe a été faite pour cette adresse.",
    blocks: [
      { type: "paragraph", text: "Bonjour," },
      {
        type: "paragraph",
        text: "Tu as demandé à choisir un nouveau mot de passe pour ton compte Usako School.",
      },
      { type: "button", label: "Choisir mon mot de passe", href: link },
      {
        type: "note",
        text: "Ce lien est valable 1 heure, et tu ne peux l'utiliser qu'une seule fois. Si tu n'as rien demandé, ignore simplement ce message : ton mot de passe actuel reste valable.",
      },
    ],
  });
  return { subject: sanitizeHeader("Choisis un nouveau mot de passe Usako School"), ...content };
}

export function buildSchoolInviteMail(input: {
  schoolName: string;
  ownerDisplay: string;
  inviteUrl: string;
  invitedEmail: string;
  siteUrl?: string;
}): SchoolMailContent & { subject: string } {
  const content = renderSchoolMail({
    title: `Invitation à rejoindre l'école ${input.schoolName}`,
    preheader: `${input.ownerDisplay} t'invite à rejoindre l'abonnement École "${input.schoolName}" sur UsakoSchool.`,
    siteUrl: input.siteUrl,
    footerReason:
      "Tu reçois ce mail parce qu'une invitation à rejoindre une école a été envoyée à cette adresse.",
    blocks: [
      { type: "paragraph", text: "Bonjour," },
      {
        type: "paragraph",
        text: `${input.ownerDisplay} t'invite à rejoindre l'abonnement École "${input.schoolName}" sur UsakoSchool.`,
      },
      {
        type: "paragraph",
        text: "Ton accès Premium enseignant sera activé dès que tu auras accepté l'invitation.",
      },
      { type: "button", label: "Rejoindre l'école", href: input.inviteUrl },
      {
        type: "note",
        text: `Si tu n'as pas encore de compte enseignant sur UsakoSchool, tu pourras le créer depuis ce lien avec ton adresse ${input.invitedEmail}.`,
      },
    ],
  });
  return {
    subject: sanitizeHeader(`Invitation à rejoindre l'école ${input.schoolName} sur UsakoSchool`),
    ...content,
  };
}

export function buildLevelOpeningMail(input: {
  level: string;
  siteUrl?: string;
}): SchoolMailContent & { subject: string } {
  const packsUrl = `${(input.siteUrl ?? "").replace(/\/$/, "")}/packs`;
  const content = renderSchoolMail({
    title: `Le ${input.level} est arrivé sur UsakoSchool`,
    preheader: `Tu avais demandé à être prévenue de l'ouverture du ${input.level}. C'est fait.`,
    siteUrl: input.siteUrl,
    footerReason: `Tu reçois ce mail parce que tu as demandé à être prévenue de l'ouverture du ${input.level} sur UsakoSchool. Tu ne recevras pas d'autre message au titre de cette demande.`,
    blocks: [
      { type: "paragraph", text: "Bonjour," },
      {
        type: "paragraph",
        text: `Tu avais demandé à être prévenue de l'ouverture du ${input.level}. Les premières fiches sont en ligne.`,
      },
      { type: "button", label: `Voir les fiches ${input.level}`, href: packsUrl },
      {
        type: "note",
        text: "C'est le seul message que tu recevras pour cette demande. Si tu as coché la lettre d'information, elle arrive séparément et tu peux t'en désinscrire à tout moment.",
      },
    ],
  });
  return {
    subject: sanitizeHeader(`Le ${input.level} est arrivé sur UsakoSchool`),
    ...content,
  };
}
