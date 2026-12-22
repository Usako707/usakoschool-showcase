// En-têtes de sécurité envoyés sur toutes les pages et routes (next.config.ts).
//
// CSP : Next.js pose des scripts inline au démarrage, d'où 'unsafe-inline'
// pour script-src (un nonce rendrait toutes les pages dynamiques). Le reste
// est fermé : seuls Stripe (formulaire de carte), unpkg (worker PDF du
// forum) et Google Analytics (mesure d'audience, chargée seulement après
// accord dans le bandeau) sont autorisés en plus du site.
// frame-ancestors 'self' : le site peut s'afficher dans ses propres aperçus,
// jamais dans le cadre d'un autre site (clickjacking).

type Header = { key: string; value: string };

const STRIPE_JS = ["https://js.stripe.com", "https://*.js.stripe.com"];

const GOOGLE_TAG_MANAGER = "https://www.googletagmanager.com";

export function contentSecurityPolicy(isDev: boolean): string {
  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    "script-src": [
      "'self'",
      "'unsafe-inline'",
      ...(isDev ? ["'unsafe-eval'"] : []),
      ...STRIPE_JS,
      "https://unpkg.com",
      GOOGLE_TAG_MANAGER,
    ],
    "style-src": ["'self'", "'unsafe-inline'"],
    "img-src": [
      "'self'",
      "data:",
      "blob:",
      "https://*.stripe.com",
      "https://www.google-analytics.com",
      "https://*.google-analytics.com",
      GOOGLE_TAG_MANAGER,
    ],
    "font-src": ["'self'", "data:"],
    "connect-src": [
      "'self'",
      "https://api.stripe.com",
      "https://*.stripe.com",
      "https://unpkg.com",
      "https://www.google-analytics.com",
      "https://*.google-analytics.com",
      // Google Analytics envoie les mesures des visiteurs de l'UE vers
      // analytics.google.com et ses sous-domaines régionaux (correction déjà
      // faite sur PixelSecret).
      "https://analytics.google.com",
      "https://*.analytics.google.com",
      GOOGLE_TAG_MANAGER,
      ...(isDev ? ["ws:", "wss:"] : []),
    ],
    "frame-src": ["'self'", "blob:", ...STRIPE_JS, "https://hooks.stripe.com"],
    "worker-src": ["'self'", "blob:", "https://unpkg.com"],
    "object-src": ["'self'", "blob:"],
    "media-src": ["'self'", "blob:", "data:"],
    "base-uri": ["'self'"],
    "form-action": ["'self'", "https://checkout.stripe.com"],
    "frame-ancestors": ["'self'"],
  };

  return Object.entries(directives)
    .map(([name, values]) => `${name} ${values.join(" ")}`)
    .join("; ");
}

export function securityHeaders(isDev: boolean): Header[] {
  return [
    { key: "Content-Security-Policy", value: contentSecurityPolicy(isDev) },
    // HTTPS obligatoire pendant un an. Sans includeSubDomains ni preload :
    // les autres sous-domaines ne sont pas concernés. Ignoré en HTTP local.
    { key: "Strict-Transport-Security", value: "max-age=31536000" },
    { key: "X-Frame-Options", value: "SAMEORIGIN" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    {
      key: "Permissions-Policy",
      value: 'camera=(), microphone=(), geolocation=(), payment=(self "https://js.stripe.com")',
    },
  ];
}
