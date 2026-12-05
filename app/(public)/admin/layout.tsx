import type { Metadata } from "next";

import { AdminNav } from "@/components/admin/admin-nav";
import { getAdminPageSession } from "@/lib/admin/admin-session";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  // La navigation n'apparaît qu'aux admins. Chaque page et chaque route
  // vérifie de nouveau le rôle côté serveur.
  const session = await getAdminPageSession();
  return (
    <div className="page-shell teacher-page-shell">
      <div className="page-panel">
        {session ? <AdminNav /> : null}
        {children}
      </div>
    </div>
  );
}
