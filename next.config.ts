import type { NextConfig } from "next";

import { securityHeaders } from "./lib/http/security-headers";
import { isStagingNoindex } from "./lib/seo";

const isDev = process.env.NODE_ENV !== "production";

// NEXT_BUILD_CPUS=4 npm run build pour aller plus vite sur une machine sans limite.
function buildCpus() {
  const value = Number.parseInt(process.env.NEXT_BUILD_CPUS ?? "", 10);
  return Number.isInteger(value) && value > 0 ? value : 1;
}

const nextConfig: NextConfig = {
  // Pas d'en-tête X-Powered-By: Next.js.
  poweredByHeader: false,
  // Le metadata streaming pose un div hidden en tête de body. Certaines
  // extensions le réécrivent (barre d'outils) avant l'hydratation React.
  htmlLimitedBots: /.*/,
  images: {
    formats: ["image/avif", "image/webp"],
  },
  transpilePackages: ["react-pdf"],
  experimental: {
    // Hébergement mutualisé : peu de processus et de threads autorisés.
    // Un seul worker pour collecter et générer les pages, en processus
    // enfant (pas de worker threads). Voir scripts/next-build.mjs.
    cpus: buildCpus(),
    workerThreads: false,
    memoryBasedWorkersCount: false,
    // proxy.ts met en tampon les corps de requête et tronque au-delà.
    // 12 Mo couvrent les envois maîtresse (10 Mo max + enveloppe multipart).
    // Les PDF prêts admin (80 Mo) ne passent pas par le proxy : voir le
    // matcher de proxy.ts et ADMIN_READY_PDF_MAX_BODY_BYTES.
    proxyClientMaxBodySize: "12mb",
  },
  async headers() {
    const headers = [...securityHeaders(isDev)];
    if (isStagingNoindex()) {
      headers.push({ key: "X-Robots-Tag", value: "noindex, nofollow" });
    }
    return [{ source: "/:path*", headers }];
  },
};

export default nextConfig;
