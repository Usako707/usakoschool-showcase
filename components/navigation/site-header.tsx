"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { CSSProperties, FocusEvent, useCallback, useEffect, useRef, useState } from "react";

import { VerifiedBadge } from "@/components/navigation/verified-badge";
import { ReadyPdfCartHeaderButton } from "@/components/packs/ready-pdf-cart";
import { StorageGauge } from "@/components/teacher/storage-gauge";
import {
  CLASSE_ENTRIES,
  CLASSE_MENU_TITLE,
  MENU_GROUPS,
  type AtelierEntry,
} from "@/lib/navigation/atelier-nav";
import { NOTIFICATIONS_CHANGED_EVENT } from "@/lib/notification-events";

// Un seul sous-menu ouvert à la fois sur ordinateur.
type DesktopMenu = "atelier" | "classe" | "espace" | "admin" | null;

type NavItem = {
  href: string;
  label: string;
  matchPrefix?: string;
  icon?: string;
  // Actif seulement sur cette page précise (pas sur ses sous-pages).
  exact?: boolean;
};

type AuthRole = "teacher" | "parent" | "admin";
type AuthContextUser = {
  id: string;
  email: string;
  role: AuthRole;
  verified?: boolean;
  premium?: boolean;
};

const homeLink: NavItem = { href: "/", label: "Accueil", icon: "🏠" };
const forumLink: NavItem = { href: "/forum", label: "Forum", icon: "🗨️" };
const packsLink: NavItem = {
  href: "/packs",
  label: "Catalogue",
  matchPrefix: "/packs",
  icon: "📦",
};
const purchasesLink: NavItem = {
  href: "/mes-achats",
  label: "Mes achats",
  matchPrefix: "/mes-achats",
  icon: "⬇️",
};
const scheduleLink: NavItem = {
  href: "/emploi-du-temps",
  label: "Emploi du temps",
  matchPrefix: "/emploi-du-temps",
  icon: "🗓️",
};
const loginLink: NavItem = {
  href: "/teacher/login",
  label: "Connexion",
  matchPrefix: "/teacher/login",
  icon: "🔐",
};

const notificationsLink: NavItem = {
  href: "/teacher/notifications",
  label: "Notifications",
  matchPrefix: "/teacher/notifications",
  icon: "🔔",
};

function atelierEntryToNavItem(entry: AtelierEntry): NavItem {
  return {
    href: entry.href,
    label: entry.label,
    icon: entry.icon,
    exact: entry.exact,
    matchPrefix: entry.exact ? undefined : entry.href,
  };
}

const mesDocumentsLink: NavItem = {
  href: "/teacher/resources",
  label: "Mes documents",
  matchPrefix: "/teacher/resources",
  icon: "📚",
};
const contactsLink: NavItem = {
  href: "/teacher/contacts",
  label: "Contacts",
  matchPrefix: "/teacher/contacts",
  icon: "👥",
};
const verificationLink: NavItem = {
  href: "/teacher/verification",
  label: "Vérification",
  matchPrefix: "/teacher/verification",
  icon: "✓",
};
const adminLinks: NavItem[] = [
  { href: "/admin", label: "Administration", matchPrefix: "/admin", icon: "🛡️" },
];

function isTeacherSpacePath(pathname: string) {
  if (!pathname.startsWith("/teacher/")) {
    return false;
  }

  if (pathname.startsWith("/teacher/login") || pathname.startsWith("/teacher/register")) {
    return false;
  }

  return true;
}

function isLinkActive(pathname: string, item: NavItem) {
  if (item.href === "/") {
    return pathname === "/";
  }

  if (item.exact) {
    return pathname === item.href;
  }

  const prefix = item.matchPrefix ?? item.href;
  return pathname.startsWith(prefix);
}

export function SiteHeader() {
  const pathname = usePathname();
  const router = useRouter();
  const headerCardRef = useRef<HTMLDivElement>(null);
  const desktopMenusRef = useRef<HTMLDivElement>(null);
  const desktopClasseMenuRef = useRef<HTMLDivElement>(null);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [desktopMenuOpen, setDesktopMenuOpen] = useState<DesktopMenu>(null);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [mobileMenuTop, setMobileMenuTop] = useState(0);
  const [authUser, setAuthUser] = useState<AuthContextUser | null>(null);
  const [authResolved, setAuthResolved] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const canReceiveNotifications = authUser?.role === "teacher" || authUser?.role === "admin";

  const updateMobileMenuTop = useCallback(() => {
    if (!headerCardRef.current) {
      return;
    }

    const headerCardRect = headerCardRef.current.getBoundingClientRect();
    setMobileMenuTop(Math.max(Math.floor(headerCardRect.bottom) + 8, 0));
  }, []);

  const closeMobileMenu = useCallback(() => {
    setIsMobileMenuOpen(false);
  }, []);

  const openMobileMenu = useCallback(() => {
    updateMobileMenuTop();
    setIsMobileMenuOpen(true);
  }, [updateMobileMenuTop]);

  const closeDesktopSubmenus = useCallback(() => {
    setDesktopMenuOpen(null);
  }, []);

  const toggleDesktopMenu = useCallback((menu: Exclude<DesktopMenu, null>) => {
    setDesktopMenuOpen((previous) => (previous === menu ? null : menu));
  }, []);

  const toggleMobileMenu = useCallback(() => {
    if (isMobileMenuOpen) {
      closeMobileMenu();
      return;
    }

    openMobileMenu();
  }, [closeMobileMenu, isMobileMenuOpen, openMobileMenu]);

  const isAuthenticated = Boolean(authUser);
  const isAdmin = authUser?.role === "admin";
  const isParent = authUser?.role === "parent";
  const showStorageGauge = isAuthenticated && isTeacherSpacePath(pathname);
  const showTeacherNavigation = isAuthenticated;
  const premiumLink: NavItem = {
    href: "/teacher/premium",
    label: authUser?.premium ? "Gérer mon abonnement" : "Passer Premium",
    matchPrefix: "/teacher/premium",
    icon: "✨",
  };
  // « Mon espace » dépend du compte.
  const espaceLinks: NavItem[] = [
    mesDocumentsLink,
    ...(isParent ? [] : [contactsLink, notificationsLink, verificationLink]),
    premiumLink,
  ];
  type MenuGroup = { title: string; links: NavItem[] };
  const atelierGroups: MenuGroup[] = MENU_GROUPS.map((group) => ({
    title: group.title,
    links: group.entries.map(atelierEntryToNavItem),
  }));
  const classeGroups: MenuGroup[] = [
    { title: CLASSE_MENU_TITLE, links: CLASSE_ENTRIES.map(atelierEntryToNavItem) },
  ];
  const espaceGroups: MenuGroup[] = [{ title: "Mon espace", links: espaceLinks }];
  const isAnyActive = (groups: MenuGroup[]) =>
    groups.some((group) => group.links.some((item) => isLinkActive(pathname, item)));
  const isAtelierActive = isAnyActive(atelierGroups);
  const isClasseActive = isAnyActive(classeGroups);
  const isEspaceActive = isAnyActive(espaceGroups) || pathname.startsWith(notificationsLink.href);
  const mobileOrderedGroups: Array<{ title: string; links: NavItem[]; pills?: boolean }> = [
    {
      title: "Accueil",
      links: [
        homeLink,
        packsLink,
        // Connecté : l'emploi du temps est dans la section « Organiser la classe ».
        ...(showTeacherNavigation ? [] : [scheduleLink]),
        ...(isAuthenticated ? [purchasesLink] : []),
      ],
    },
    ...(showTeacherNavigation
      ? [
          { title: "Mon atelier", links: [] as NavItem[], pills: true },
          ...atelierGroups,
          ...classeGroups,
          ...espaceGroups,
        ]
      : []),
    ...(showTeacherNavigation && isAdmin ? [{ title: "Administration", links: adminLinks }] : []),
    { title: "Forum", links: [forumLink] },
  ];

  const mobileMenuStyle = {
    "--site-mobile-menu-top": `${mobileMenuTop}px`,
  } as CSSProperties;

  const closeDesktopSubmenusIfBlurredOutside = useCallback(
    (event: FocusEvent<HTMLDivElement>) => {
      const relatedTarget = event.relatedTarget;

      if (!(relatedTarget instanceof Node)) {
        return;
      }

      if (
        !desktopMenusRef.current?.contains(relatedTarget) &&
        !desktopClasseMenuRef.current?.contains(relatedTarget)
      ) {
        closeDesktopSubmenus();
      }
    },
    [closeDesktopSubmenus],
  );

  const closeMenus = useCallback(() => {
    closeMobileMenu();
    closeDesktopSubmenus();
  }, [closeDesktopSubmenus, closeMobileMenu]);

  const handleLogout = async () => {
    if (isLoggingOut) {
      return;
    }

    try {
      setIsLoggingOut(true);
      await fetch("/api/auth/logout", { method: "POST" });
    } finally {
      setAuthUser(null);
      closeMenus();
      router.replace("/");
      router.refresh();
      setIsLoggingOut(false);
    }
  };

  useEffect(() => {
    if (typeof document === "undefined") {
      return;
    }

    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) {
        return;
      }

      if (
        !desktopMenusRef.current?.contains(target) &&
        !desktopClasseMenuRef.current?.contains(target)
      ) {
        closeDesktopSubmenus();
      }
    };

    if (!desktopMenuOpen) {
      return;
    }

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("touchstart", handlePointerDown);

    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("touchstart", handlePointerDown);
    };
  }, [closeDesktopSubmenus, desktopMenuOpen]);

  useEffect(() => {
    closeMenus();
  }, [pathname, closeMenus]);

  useEffect(() => {
    if (typeof document === "undefined") {
      return;
    }

    if (!desktopMenuOpen && !isMobileMenuOpen) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        closeMenus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [closeMenus, desktopMenuOpen, isMobileMenuOpen]);

  useEffect(() => {
    if (typeof document === "undefined") {
      return;
    }

    const closeIfMobile = () => {
      if (window.innerWidth < 1024) {
        closeDesktopSubmenus();
      }
    };

    closeIfMobile();
    window.addEventListener("resize", closeIfMobile);

    if (isMobileMenuOpen) {
      const previousOverflow = document.body.style.overflow;
      const previousHtmlOverflow = document.documentElement.style.overflow;
      const previousPaddingRight = document.body.style.paddingRight;
      const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;

      document.body.style.overflow = "hidden";
      document.documentElement.style.overflow = "hidden";
      if (scrollbarWidth > 0) {
        document.body.style.paddingRight = `${scrollbarWidth}px`;
      }

      return () => {
        document.body.style.overflow = previousOverflow;
        document.documentElement.style.overflow = previousHtmlOverflow;
        document.body.style.paddingRight = previousPaddingRight;
        window.removeEventListener("resize", closeIfMobile);
      };
    }

    return () => {
      window.removeEventListener("resize", closeIfMobile);
    };
  }, [closeDesktopSubmenus, isMobileMenuOpen]);

  useEffect(() => {
    if (!isMobileMenuOpen) {
      return;
    }

    updateMobileMenuTop();
    window.addEventListener("resize", updateMobileMenuTop);

    return () => {
      window.removeEventListener("resize", updateMobileMenuTop);
    };
  }, [isMobileMenuOpen, updateMobileMenuTop]);

  useEffect(() => {
    let isCancelled = false;

    async function loadContext() {
      try {
        const response = await fetch("/api/auth/me");
        const payload = (await response.json()) as { user: AuthContextUser | null };
        if (!isCancelled) {
          setAuthUser(payload.user);
        }
      } catch {
        if (!isCancelled) {
          setAuthUser(null);
        }
      } finally {
        if (!isCancelled) {
          setAuthResolved(true);
        }
      }
    }

    void loadContext();

    return () => {
      isCancelled = true;
    };
  }, [pathname]);

  const loadUnreadCount = useCallback(async () => {
    if (!canReceiveNotifications) {
      setUnreadCount(0);
      return;
    }

    try {
      const response = await fetch("/api/teacher/notifications?countOnly=1");
      const payload = (await response.json()) as { unreadCount?: number };

      if (response.ok) {
        setUnreadCount(payload.unreadCount ?? 0);
      }
    } catch {
      setUnreadCount(0);
    }
  }, [canReceiveNotifications]);

  useEffect(() => {
    void loadUnreadCount();
  }, [loadUnreadCount, pathname]);

  useEffect(() => {
    const onChanged = () => {
      void loadUnreadCount();
    };

    window.addEventListener(NOTIFICATIONS_CHANGED_EVENT, onChanged);
    return () => window.removeEventListener(NOTIFICATIONS_CHANGED_EVENT, onChanged);
  }, [loadUnreadCount]);

  const navLinkStyle = (active: boolean): CSSProperties => ({
    display: "inline-flex",
    alignItems: "center",
    gap: "5px",
    padding: "7px 9px",
    borderRadius: "10px",
    fontSize: "13px",
    fontWeight: active ? 700 : 500,
    color: active ? "#8662af" : "#1c2857",
    background: active ? "rgba(134,98,175,0.1)" : "transparent",
    textDecoration: "none",
    border: "none",
    cursor: "pointer",
    whiteSpace: "nowrap",
    transition: "background 0.15s, color 0.15s",
  });

  const dropdownLinkStyle = (active: boolean): CSSProperties => ({
    display: "flex",
    alignItems: "center",
    gap: "8px",
    padding: "8px 12px",
    borderRadius: "8px",
    fontSize: "13px",
    fontWeight: active ? 600 : 400,
    color: active ? "#8662af" : "#1c2857",
    background: active ? "rgba(134,98,175,0.08)" : "transparent",
    textDecoration: "none",
    whiteSpace: "nowrap",
  });

  const mobileLinkStyle = (active: boolean): CSSProperties => ({
    display: "flex",
    alignItems: "center",
    gap: "8px",
    padding: "10px 12px",
    borderRadius: "10px",
    fontSize: "14px",
    fontWeight: active ? 600 : 400,
    color: active ? "#8662af" : "#1c2857",
    background: active ? "rgba(134,98,175,0.08)" : "transparent",
    textDecoration: "none",
    border: "none",
    cursor: "pointer",
    width: "100%",
    textAlign: "left",
  });

  const iconStyle: CSSProperties = {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    width: "1.1rem",
    lineHeight: 1,
    flexShrink: 0,
  };

  const verifiedPillStyle: CSSProperties = {
    display: "inline-flex",
    alignItems: "center",
    marginLeft: "4px",
    padding: "4px 8px",
    borderRadius: "999px",
    background: "rgba(134,98,175,0.12)",
    color: "#6b4d91",
    fontSize: "11px",
    fontWeight: 700,
    textDecoration: "none",
  };

  const verifiedBadgeLinkStyle: CSSProperties = {
    display: "inline-flex",
    alignItems: "center",
    marginLeft: "2px",
    padding: "2px",
    borderRadius: "999px",
    textDecoration: "none",
    lineHeight: 0,
  };

  const unverifiedPillStyle: CSSProperties = {
    ...verifiedPillStyle,
    background: "rgba(242,139,130,0.16)",
    color: "#c0392b",
  };

  const roleBadgeStyle: CSSProperties = {
    display: "inline-flex",
    alignItems: "center",
    padding: "4px 10px",
    borderRadius: "999px",
    background: "rgba(28,40,87,0.08)",
    color: "#1c2857",
    fontSize: "11px",
    fontWeight: 700,
    whiteSpace: "nowrap",
  };

  function roleBadgeLabel(role: AuthRole) {
    if (role === "admin") return "Admin";
    if (role === "parent") return "Compte parent";
    return "Compte enseignant";
  }

  const countBadgeStyle: CSSProperties = {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    minWidth: "18px",
    height: "18px",
    padding: "0 5px",
    borderRadius: "999px",
    background: "#c0392b",
    color: "#fff",
    fontSize: "11px",
    fontWeight: 700,
    lineHeight: 1,
  };

  const unreadLabel = unreadCount > 99 ? "99+" : String(unreadCount);

  const mobileIconStyle: CSSProperties = {
    ...iconStyle,
    width: "1.18rem",
  };

  const dropdownPanelStyle = (isOpen: boolean): CSSProperties => ({
    position: "absolute",
    top: "calc(100% + 6px)",
    left: 0,
    minWidth: "240px",
    maxHeight: "calc(100vh - 140px)",
    overflowY: "auto",
    background: "white",
    border: "1px solid rgba(255,255,255,0.8)",
    borderRadius: "12px",
    boxShadow: "0 8px 32px rgba(29,47,106,0.12)",
    padding: "6px",
    display: isOpen ? "flex" : "none",
    flexDirection: "column",
    gap: "2px",
    zIndex: 50,
  });

  const dropdownTitleStyle: CSSProperties = {
    fontSize: "11px",
    fontWeight: 700,
    color: "#8662af",
    textTransform: "uppercase",
    letterSpacing: "0.05em",
    padding: "4px 12px 2px",
  };

  const arrowStyle = (isOpen: boolean): CSSProperties => ({
    fontSize: "10px",
    marginLeft: "2px",
    transition: "transform 0.2s",
    transform: isOpen ? "rotate(180deg)" : "rotate(0)",
  });

  const renderDesktopGroups = (groups: MenuGroup[], showTitles = true) =>
    groups.map((group, groupIndex) => (
      <div
        key={group.title}
        role="group"
        aria-label={group.title}
        style={{
          display: "flex",
          flexDirection: "column",
          gap: "2px",
          ...(groupIndex > 0
            ? {
                borderTop: "1px solid rgba(134,98,175,0.15)",
                marginTop: "4px",
                paddingTop: "6px",
              }
            : {}),
        }}
      >
        {showTitles ? <span style={dropdownTitleStyle}>{group.title}</span> : null}
        {group.links.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            style={dropdownLinkStyle(isLinkActive(pathname, item))}
            onClick={closeMenus}
          >
            {item.icon ? (
              <span style={iconStyle} aria-hidden="true">
                {item.icon}
              </span>
            ) : null}
            <span>{item.label}</span>
          </Link>
        ))}
      </div>
    ));

  return (
    <header style={{ position: "sticky", top: 0, zIndex: 42, width: "100%" }}>
      <div style={{ maxWidth: "96rem", margin: "0 auto", padding: "12px 16px" }}>
        <div
          ref={headerCardRef}
          className="rounded-[16px]"
          style={{
            background:
              "radial-gradient(circle at 14% 10%, rgba(255,255,255,0.85), transparent 32%), linear-gradient(150deg, rgba(249,253,255,0.95), rgba(235,245,255,0.95))",
            backdropFilter: "blur(12px)",
            border: "1px solid rgba(255,255,255,0.7)",
            boxShadow: "0 2px 20px rgba(29,47,106,0.08)",
            padding: "10px 20px",
            display: "flex",
            flexDirection: "column",
            gap: "10px",
            position: "relative",
            zIndex: 45,
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "flex-start",
              justifyContent: "space-between",
              flexWrap: "nowrap",
              gap: "8px",
            }}
          >
            <Link
              href="/"
              aria-label="Retour accueil Usako School"
              onClick={closeMenus}
              style={{
                display: "flex",
                alignItems: "center",
                gap: "10px",
                textDecoration: "none",
                flexShrink: 0,
                alignSelf: "center",
              }}
            >
              <span
                style={{
                  position: "relative",
                  display: "inline-block",
                  width: 42,
                  height: 42,
                  borderRadius: "50%",
                  overflow: "hidden",
                  flexShrink: 0,
                }}
              >
                <Image
                  src="/assets/usako-witch.png"
                  alt="Usako School"
                  fill
                  sizes="42px"
                  priority
                  style={{ objectFit: "cover", objectPosition: "center" }}
                />
              </span>
              <span style={{ display: "flex", flexDirection: "column", lineHeight: 1.2 }}>
                <strong style={{ color: "#1c2857", fontSize: "15px" }}>Usako School</strong>
                <span style={{ color: "#64748b", fontSize: "11px" }}>Apprendre en jouant</span>
              </span>
            </Link>

            <nav
              className="site-nav-desktop"
              aria-label="Navigation principale"
              style={{
                alignItems: "center",
                gap: "4px",
                flex: 1,
                flexWrap: "wrap",
                justifyContent: "flex-end",
              }}
            >
              <Link
                href={homeLink.href}
                style={navLinkStyle(isLinkActive(pathname, homeLink))}
                onClick={closeMenus}
              >
                {homeLink.icon ? (
                  <span style={iconStyle} aria-hidden="true">
                    {homeLink.icon}
                  </span>
                ) : null}
                <span>{homeLink.label}</span>
              </Link>
              <Link
                href={packsLink.href}
                style={navLinkStyle(isLinkActive(pathname, packsLink))}
                onClick={closeMenus}
              >
                {packsLink.icon ? (
                  <span style={iconStyle} aria-hidden="true">
                    {packsLink.icon}
                  </span>
                ) : null}
                <span>{packsLink.label}</span>
              </Link>
              <div ref={desktopClasseMenuRef} style={{ position: "relative" }}>
                <button
                  type="button"
                  style={navLinkStyle(isClasseActive)}
                  onClick={() => toggleDesktopMenu("classe")}
                  aria-expanded={desktopMenuOpen === "classe"}
                  aria-haspopup="menu"
                  aria-controls="desktop-classe-submenu"
                >
                  <span style={iconStyle} aria-hidden="true">
                    🏫
                  </span>
                  <span>{CLASSE_MENU_TITLE}</span>
                  <span style={arrowStyle(desktopMenuOpen === "classe")} aria-hidden="true">
                    ▾
                  </span>
                </button>
                <div
                  id="desktop-classe-submenu"
                  style={dropdownPanelStyle(desktopMenuOpen === "classe")}
                  role="menu"
                  onBlurCapture={closeDesktopSubmenusIfBlurredOutside}
                >
                  {renderDesktopGroups(classeGroups, false)}
                </div>
              </div>
              {isAuthenticated ? (
                <Link
                  href={purchasesLink.href}
                  style={navLinkStyle(isLinkActive(pathname, purchasesLink))}
                  onClick={closeMenus}
                >
                  {purchasesLink.icon ? (
                    <span style={iconStyle} aria-hidden="true">
                      {purchasesLink.icon}
                    </span>
                  ) : null}
                  <span>{purchasesLink.label}</span>
                </Link>
              ) : null}
              {showTeacherNavigation ? (
                <>
                  <div ref={desktopMenusRef} style={{ display: "contents" }}>
                    <div style={{ position: "relative" }}>
                      <button
                        type="button"
                        style={navLinkStyle(isAtelierActive)}
                        onClick={() => toggleDesktopMenu("atelier")}
                        aria-expanded={desktopMenuOpen === "atelier"}
                        aria-haspopup="menu"
                        aria-controls="desktop-teacher-submenu"
                      >
                        <span style={iconStyle} aria-hidden="true">
                          🧭
                        </span>
                        <span>Mon atelier</span>
                        <span style={arrowStyle(desktopMenuOpen === "atelier")} aria-hidden="true">
                          ▾
                        </span>
                      </button>
                      {authUser?.role === "teacher" && authUser.verified ? (
                        <Link
                          href="/teacher/verification"
                          style={verifiedBadgeLinkStyle}
                          onClick={closeMenus}
                          title="Enseignant vérifié"
                          aria-label="Enseignant vérifié"
                        >
                          <VerifiedBadge />
                        </Link>
                      ) : null}
                      {authUser?.role === "teacher" && authUser.verified === false ? (
                        <Link
                          href="/teacher/verification"
                          style={unverifiedPillStyle}
                          onClick={closeMenus}
                        >
                          Vérifier que je suis enseignant
                        </Link>
                      ) : null}
                      <div
                        id="desktop-teacher-submenu"
                        style={dropdownPanelStyle(desktopMenuOpen === "atelier")}
                        role="menu"
                        onBlurCapture={closeDesktopSubmenusIfBlurredOutside}
                      >
                        {renderDesktopGroups(atelierGroups)}
                      </div>
                    </div>
                    <div style={{ position: "relative" }}>
                      <button
                        type="button"
                        style={navLinkStyle(isEspaceActive)}
                        onClick={() => toggleDesktopMenu("espace")}
                        aria-expanded={desktopMenuOpen === "espace"}
                        aria-haspopup="menu"
                        aria-controls="desktop-espace-submenu"
                      >
                        <span style={iconStyle} aria-hidden="true">
                          👤
                        </span>
                        <span>Mon espace</span>
                        <span style={arrowStyle(desktopMenuOpen === "espace")} aria-hidden="true">
                          ▾
                        </span>
                      </button>
                      <div
                        id="desktop-espace-submenu"
                        style={dropdownPanelStyle(desktopMenuOpen === "espace")}
                        role="menu"
                        onBlurCapture={closeDesktopSubmenusIfBlurredOutside}
                      >
                        {/* Notifications reste dans la barre du haut (et le menu mobile). */}
                        {/* Le badge du compte est ici pour que la barre tienne sur une ligne. */}
                        {authUser ? (
                          <span
                            style={{
                              ...roleBadgeStyle,
                              alignSelf: "flex-start",
                              margin: "4px 6px 4px",
                            }}
                          >
                            {roleBadgeLabel(authUser.role)}
                          </span>
                        ) : null}
                        {renderDesktopGroups(
                          espaceGroups.map((group) => ({
                            ...group,
                            links: group.links.filter(
                              (item) => item.href !== notificationsLink.href,
                            ),
                          })),
                          false,
                        )}
                      </div>
                    </div>
                    {isAdmin ? (
                      <div style={{ position: "relative" }}>
                        <button
                          type="button"
                          style={navLinkStyle(false)}
                          onClick={() => toggleDesktopMenu("admin")}
                          aria-expanded={desktopMenuOpen === "admin"}
                          aria-haspopup="menu"
                          aria-controls="desktop-admin-submenu"
                        >
                          <span style={iconStyle} aria-hidden="true">
                            🛡️
                          </span>
                          <span>Administration</span>
                          <span style={arrowStyle(desktopMenuOpen === "admin")} aria-hidden="true">
                            ▾
                          </span>
                        </button>
                        <div
                          id="desktop-admin-submenu"
                          style={dropdownPanelStyle(desktopMenuOpen === "admin")}
                          role="menu"
                          onBlurCapture={closeDesktopSubmenusIfBlurredOutside}
                        >
                          {adminLinks.map((item) => (
                            <Link
                              key={item.href}
                              href={item.href}
                              style={dropdownLinkStyle(isLinkActive(pathname, item))}
                              onClick={closeMenus}
                            >
                              {item.icon ? (
                                <span style={iconStyle} aria-hidden="true">
                                  {item.icon}
                                </span>
                              ) : null}
                              <span>{item.label}</span>
                            </Link>
                          ))}
                        </div>
                      </div>
                    ) : null}
                  </div>
                  {canReceiveNotifications ? (
                    <Link
                      href={notificationsLink.href}
                      style={navLinkStyle(isLinkActive(pathname, notificationsLink))}
                      onClick={closeMenus}
                      aria-label={
                        unreadCount > 0
                          ? `Notifications, ${unreadCount} non lue(s)`
                          : "Notifications"
                      }
                    >
                      <span style={iconStyle} aria-hidden="true">
                        🔔
                      </span>
                      <span>Notifications</span>
                      {unreadCount > 0 ? <span style={countBadgeStyle}>{unreadLabel}</span> : null}
                    </Link>
                  ) : null}
                  <Link
                    href={forumLink.href}
                    style={navLinkStyle(isLinkActive(pathname, forumLink))}
                    onClick={closeMenus}
                  >
                    {forumLink.icon ? (
                      <span style={iconStyle} aria-hidden="true">
                        {forumLink.icon}
                      </span>
                    ) : null}
                    <span>{forumLink.label}</span>
                  </Link>
                </>
              ) : (
                <Link
                  href={forumLink.href}
                  style={navLinkStyle(isLinkActive(pathname, forumLink))}
                  onClick={closeMenus}
                >
                  {forumLink.icon ? (
                    <span style={iconStyle} aria-hidden="true">
                      {forumLink.icon}
                    </span>
                  ) : null}
                  <span>{forumLink.label}</span>
                </Link>
              )}
              {isAuthenticated ? (
                <button
                  type="button"
                  style={{
                    ...navLinkStyle(false),
                    color: "#c0392b",
                    fontWeight: 500,
                  }}
                  onClick={() => {
                    void handleLogout();
                  }}
                  disabled={isLoggingOut}
                >
                  {isLoggingOut ? "Déconnexion..." : "Déconnexion"}
                </button>
              ) : authResolved ? (
                <Link
                  href={loginLink.href}
                  prefetch={false}
                  style={navLinkStyle(isLinkActive(pathname, loginLink))}
                  onClick={closeMenus}
                >
                  {loginLink.icon ? (
                    <span style={iconStyle} aria-hidden="true">
                      {loginLink.icon}
                    </span>
                  ) : null}
                  <span>{loginLink.label}</span>
                </Link>
              ) : null}
            </nav>

            {/* Panier et Menu restent groupés à droite, à toutes les largeurs. */}
            <div
              className="site-header-actions"
              style={{
                display: "flex",
                alignItems: "center",
                gap: "8px",
                marginLeft: "auto",
                flexShrink: 0,
                alignSelf: "center",
              }}
            >
              <ReadyPdfCartHeaderButton />

              <button
                type="button"
                className="site-menu-toggle"
                onClick={toggleMobileMenu}
                aria-expanded={isMobileMenuOpen}
                aria-controls="site-mobile-menu"
                style={{
                  background: "rgba(134,98,175,0.1)",
                  border: "none",
                  borderRadius: "10px",
                  padding: "8px 14px",
                  fontSize: "13px",
                  fontWeight: 600,
                  color: "#8662af",
                  cursor: "pointer",
                  flexShrink: 0,
                  alignSelf: "center",
                }}
              >
                {isMobileMenuOpen ? "✕" : "Menu"}
              </button>
            </div>
          </div>
          {showStorageGauge ? <StorageGauge refreshKey={pathname} /> : null}
        </div>

        <div
          onClick={closeMenus}
          role="presentation"
          aria-hidden="true"
          style={{
            position: "fixed",
            inset: 0,
            background: isMobileMenuOpen ? "rgba(29,47,106,0.3)" : "transparent",
            backdropFilter: isMobileMenuOpen ? "blur(2px)" : "none",
            pointerEvents: isMobileMenuOpen ? "auto" : "none",
            opacity: isMobileMenuOpen ? 1 : 0,
            transition: "opacity 0.2s, backdrop-filter 0.2s",
            zIndex: 39,
          }}
        />
        <div
          id="site-mobile-menu"
          style={{
            ...mobileMenuStyle,
            position: "fixed",
            top: `${mobileMenuTop}px`,
            left: "16px",
            right: "16px",
            bottom: 0,
            background: "rgba(255,255,255,0.97)",
            backdropFilter: "blur(12px)",
            overflowY: "auto",
            padding: "20px 16px",
            display: "flex",
            flexDirection: "column",
            gap: "16px",
            zIndex: 41,
            borderRadius: "16px 16px 0 0",
            boxShadow: "0 -4px 24px rgba(29,47,106,0.08)",
            transform: isMobileMenuOpen ? "translateY(0)" : "translateY(-10px)",
            opacity: isMobileMenuOpen ? 1 : 0,
            pointerEvents: isMobileMenuOpen ? "auto" : "none",
            transition: "transform 0.2s, opacity 0.2s",
          }}
          onClick={(event) => event.stopPropagation()}
          aria-hidden={!isMobileMenuOpen}
        >
          {mobileOrderedGroups.map((group) => (
            <section
              key={group.title}
              style={{ display: "flex", flexDirection: "column", gap: "6px" }}
            >
              <h2
                style={{
                  fontSize: "11px",
                  fontWeight: 700,
                  color: "#8662af",
                  textTransform: "uppercase",
                  letterSpacing: "0.05em",
                  padding: "0 8px",
                  margin: 0,
                }}
              >
                {group.title}
              </h2>
              {group.pills && authUser?.role === "teacher" && authUser.verified ? (
                <Link
                  href="/teacher/verification"
                  style={{ ...verifiedBadgeLinkStyle, marginLeft: "8px", alignSelf: "flex-start" }}
                  onClick={closeMenus}
                  title="Enseignant vérifié"
                  aria-label="Enseignant vérifié"
                >
                  <VerifiedBadge size={22} />
                </Link>
              ) : null}
              {group.pills && authUser?.role === "teacher" && authUser.verified === false ? (
                <Link
                  href="/teacher/verification"
                  style={{ ...unverifiedPillStyle, alignSelf: "flex-start" }}
                  onClick={closeMenus}
                >
                  Vérifier mon métier
                </Link>
              ) : null}
              <div
                style={{
                  display: group.links.length > 0 ? "flex" : "none",
                  flexDirection: "column",
                  gap: "2px",
                }}
              >
                {group.links.map((item) => (
                  <Link
                    key={item.href}
                    href={item.href}
                    style={mobileLinkStyle(isLinkActive(pathname, item))}
                    onClick={closeMenus}
                  >
                    {item.icon ? (
                      <span style={mobileIconStyle} aria-hidden="true">
                        {item.icon}
                      </span>
                    ) : null}
                    <span>{item.label}</span>
                    {item.href === notificationsLink.href && unreadCount > 0 ? (
                      <span style={countBadgeStyle}>{unreadLabel}</span>
                    ) : null}
                  </Link>
                ))}
              </div>
            </section>
          ))}
          <section style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            <h2
              style={{
                fontSize: "11px",
                fontWeight: 700,
                color: "#8662af",
                textTransform: "uppercase",
                letterSpacing: "0.05em",
                padding: "0 8px",
                margin: 0,
              }}
            >
              Session
            </h2>
            <div style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
              {isAuthenticated && authUser ? (
                <span style={{ ...roleBadgeStyle, alignSelf: "flex-start", margin: "0 8px 6px" }}>
                  {roleBadgeLabel(authUser.role)}
                </span>
              ) : null}
              {isAuthenticated ? (
                <button
                  type="button"
                  style={{
                    ...mobileLinkStyle(false),
                    color: "#c0392b",
                  }}
                  onClick={() => {
                    void handleLogout();
                  }}
                  disabled={isLoggingOut}
                >
                  {isLoggingOut ? "Déconnexion..." : "Déconnexion"}
                </button>
              ) : authResolved ? (
                <Link
                  href={loginLink.href}
                  prefetch={false}
                  style={mobileLinkStyle(isLinkActive(pathname, loginLink))}
                  onClick={closeMenus}
                >
                  {loginLink.icon ? (
                    <span style={mobileIconStyle} aria-hidden="true">
                      {loginLink.icon}
                    </span>
                  ) : null}
                  <span>{loginLink.label}</span>
                </Link>
              ) : null}
            </div>
          </section>
        </div>
      </div>
    </header>
  );
}
