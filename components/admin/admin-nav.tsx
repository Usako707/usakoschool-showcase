"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

// Navigation de l'administration, par grandes sections.
const SECTIONS: { href: string; label: string; match: (path: string) => boolean }[] = [
  { href: "/admin", label: "Tableau de bord", match: (p) => p === "/admin" },
  { href: "/admin/clients", label: "Clients", match: (p) => p.startsWith("/admin/clients") },
  { href: "/admin/paiements", label: "Paiements", match: (p) => p.startsWith("/admin/paiements") },
  {
    href: "/admin/offres",
    label: "Offres et cadeaux",
    match: (p) => p.startsWith("/admin/offres"),
  },
  { href: "/admin/pdf-prets", label: "Packs", match: (p) => p.startsWith("/admin/pdf-prets") },
  {
    href: "/admin/verifications",
    label: "Vérifications",
    match: (p) => p.startsWith("/admin/verifications"),
  },
  { href: "/admin/forum", label: "Forum", match: (p) => p.startsWith("/admin/forum") },
  {
    href: "/admin/liste-attente",
    label: "Liste d'attente",
    match: (p) => p.startsWith("/admin/liste-attente"),
  },
  {
    href: "/admin/teacher",
    label: "Espace maîtresse",
    match: (p) => p.startsWith("/admin/teacher"),
  },
];

export function AdminNav() {
  const pathname = usePathname() ?? "/admin";
  return (
    <nav
      aria-label="Administration"
      style={{
        display: "flex",
        flexWrap: "wrap",
        gap: "6px",
        padding: "8px",
        marginBottom: "24px",
        borderRadius: "16px",
        background: "rgba(134,98,175,0.08)",
      }}
    >
      {SECTIONS.map((section) => {
        const active = section.match(pathname);
        return (
          <Link
            key={section.href}
            href={section.href}
            aria-current={active ? "page" : undefined}
            style={{
              padding: "8px 14px",
              borderRadius: "12px",
              fontSize: "14px",
              fontWeight: 700,
              textDecoration: "none",
              color: active ? "#fff" : "#4b3a68",
              background: active ? "#6b4d91" : "transparent",
            }}
          >
            {section.label}
          </Link>
        );
      })}
    </nav>
  );
}
