import type { ReactNode } from "react";

export function LegalPage({
  title,
  intro,
  updatedAt,
  children,
}: {
  title: string;
  intro: ReactNode;
  updatedAt: ReactNode;
  children: ReactNode;
}) {
  return (
    <main className="w-full max-w-4xl mx-auto px-4 py-8">
      <article className="legal-page">
        <h1 className="font-title text-4xl font-bold">{title}</h1>
        <p className="legal-intro">{intro}</p>
        {updatedAt ? <p className="legal-updated">Dernière mise à jour : {updatedAt}</p> : null}
        {children}
      </article>
    </main>
  );
}

export function LegalSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="legal-section">
      <h2 className="font-title">{title}</h2>
      {children}
    </section>
  );
}

/** Information à compléter avant la mise en ligne : bien visible à l'écran. */
export function ToFill({ children }: { children: ReactNode }) {
  return <mark className="legal-placeholder">{children}</mark>;
}
