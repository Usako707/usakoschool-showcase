import type { MetadataRoute } from "next";

import { getSiteUrl, isStagingNoindex } from "@/lib/seo";

export default function robots(): MetadataRoute.Robots {
  if (isStagingNoindex()) {
    return {
      rules: {
        userAgent: "*",
        disallow: "/",
      },
    };
  }

  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/teacher", "/admin", "/api"],
    },
    sitemap: `${getSiteUrl()}/sitemap.xml`,
  };
}
