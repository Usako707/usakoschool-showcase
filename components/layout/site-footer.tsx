import Link from "next/link";

import { CookieChoicesButton } from "@/components/analytics/cookie-choices-button";

const links = [
  { href: "/mentions-legales", label: "Mentions légales" },
  { href: "/cgv", label: "CGV" },
  { href: "/confidentialite", label: "Confidentialité" },
  { href: "/mon-compte", label: "Mon compte" },
];

export function SiteFooter() {
  return (
    <footer className="site-footer" aria-label="Informations légales">
      <nav className="site-footer-links">
        {links.map((link) => (
          <Link key={link.href} href={link.href}>
            {link.label}
          </Link>
        ))}
        <CookieChoicesButton />
      </nav>
      <p className="site-footer-note">UsakoSchool, fait avec soin pour la classe.</p>
    </footer>
  );
}
