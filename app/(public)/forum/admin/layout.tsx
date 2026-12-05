import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Modération forum",
  robots: { index: false, follow: false },
};

export default function ForumAdminLayout({ children }: { children: React.ReactNode }) {
  return children;
}
