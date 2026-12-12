import type { Metadata } from "next";

import { ResetPasswordForm } from "@/components/account/reset-password-form";

export const metadata: Metadata = {
  title: "Nouveau mot de passe",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function ReinitialiserMotDePassePage() {
  return <ResetPasswordForm />;
}
