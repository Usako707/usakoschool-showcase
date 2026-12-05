type PackCoverProps = {
  src: string | null | undefined;
  label: string;
  size?: number;
};

// Vignette de couverture d'un pack, même image que sur la fiche produit.
export function PackCover({ src, label, size = 104 }: PackCoverProps) {
  const frame = {
    width: size,
    height: size,
    flex: "0 0 auto",
    borderRadius: "12px",
    background: "#f8f6fc",
    border: "1px solid rgba(134,98,175,0.14)",
    overflow: "hidden",
  } as const;

  if (!src) {
    return (
      <div
        role="img"
        aria-label={`Aperçu à venir pour le pack ${label}`}
        style={{
          ...frame,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          color: "#8662af",
          fontSize: size >= 88 ? "12px" : "11px",
          fontWeight: 700,
          textAlign: "center",
          padding: "8px",
        }}
      >
        Aperçu à venir
      </div>
    );
  }

  return (
    <div style={frame}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={`Couverture du pack ${label}`}
        width={size}
        height={size}
        loading="lazy"
        style={{ width: "100%", height: "100%", objectFit: "contain", display: "block" }}
      />
    </div>
  );
}
