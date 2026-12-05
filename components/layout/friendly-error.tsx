import Link from "next/link";

type FriendlyErrorProps = {
  title: string;
  message: string;
  onRetry?: () => void;
};

const homeStyle = {
  display: "inline-block",
  background: "linear-gradient(135deg, #8662af, #6b4d91)",
  padding: "12px 22px",
  color: "white",
  textDecoration: "none",
  border: "none",
  borderRadius: "12px",
  fontWeight: 700,
  fontSize: "14px",
  cursor: "pointer",
} as const;

const retryStyle = {
  ...homeStyle,
  background: "white",
  color: "#6b4d91",
  boxShadow: "inset 0 0 0 2px rgba(134, 98, 175, 0.35)",
};

export function FriendlyError({ title, message, onRetry }: FriendlyErrorProps) {
  return (
    <main className="w-full max-w-4xl mx-auto px-4 py-8">
      <h1 className="font-title text-4xl font-bold" style={{ color: "#1c2857", margin: 0 }}>
        {title}
      </h1>
      <p className="text-base leading-relaxed" style={{ color: "#64748b", marginTop: "12px" }}>
        {message}
      </p>
      <div style={{ display: "flex", flexWrap: "wrap", gap: "12px", marginTop: "20px" }}>
        {onRetry ? (
          <button
            type="button"
            onClick={onRetry}
            className="font-bold rounded-xl text-sm"
            style={retryStyle}
          >
            Réessayer
          </button>
        ) : null}
        <Link href="/" className="font-bold rounded-xl text-sm" style={homeStyle}>
          Retour à l&apos;accueil
        </Link>
      </div>
    </main>
  );
}
