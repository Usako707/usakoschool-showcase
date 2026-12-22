import { LevelWaitlistForm } from "@/components/packs/level-waitlist-form";

const AVAILABLE_LEVELS = ["PS", "MS", "GS", "CP"] as const;

const chipStyle = {
  display: "inline-flex",
  alignItems: "center",
  padding: "6px 14px",
  borderRadius: "999px",
  background: "white",
  color: "#1c2857",
  border: "1px solid rgba(134,98,175,0.22)",
  fontWeight: 700,
  fontSize: "14px",
} as const;

// Bandeau de l'accueil : les niveaux déjà là, puis ceux qui arrivent.
// Ces derniers sont cliquables pour demander une alerte d'ouverture.
export function UpcomingLevels() {
  return (
    <section
      aria-labelledby="niveaux-titre"
      style={{
        marginTop: "40px",
        paddingTop: "28px",
        borderTop: "1px solid rgba(134,98,175,0.15)",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: "12px",
        textAlign: "center",
      }}
    >
      <h2
        id="niveaux-titre"
        className="font-title text-xl font-bold"
        style={{ color: "#1c2857", margin: 0 }}
      >
        Le site grandit, niveau après niveau
      </h2>
      <p className="text-sm" style={{ color: "#64748b", margin: 0 }}>
        De nouveaux niveaux arrivent bientôt. Clique sur l&apos;un d&apos;eux pour être prévenue.
      </p>
      <ul
        aria-label="Niveaux"
        style={{
          listStyle: "none",
          margin: 0,
          padding: 0,
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "center",
          gap: "8px",
        }}
      >
        {AVAILABLE_LEVELS.map((level) => (
          <li key={level} style={chipStyle}>
            {level}
          </li>
        ))}
      </ul>
      <LevelWaitlistForm />
    </section>
  );
}
