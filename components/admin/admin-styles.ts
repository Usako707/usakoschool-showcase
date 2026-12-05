// Styles partagés des pages admin des PDF prêts à imprimer.
export const adminInputStyle = {
  width: "100%",
  padding: "10px 12px",
  borderRadius: "10px",
  border: "1px solid rgba(134,98,175,0.25)",
  fontSize: "14px",
  background: "#fff",
};

export const adminLabelStyle = {
  display: "flex",
  flexDirection: "column" as const,
  gap: "6px",
  fontSize: "14px",
  fontWeight: 600,
  color: "#1c2857",
};

export const adminHintStyle = { fontSize: "12px", fontWeight: 400, color: "#64748b" };

export const adminSmallButton = {
  padding: "6px 10px",
  borderRadius: "8px",
  border: "1px solid rgba(134,98,175,0.25)",
  background: "#fff",
  color: "#6b4d91",
  fontSize: "13px",
  cursor: "pointer",
};

export const adminPrimaryButton = {
  padding: "10px 18px",
  borderRadius: "999px",
  border: "none",
  background: "#8662af",
  color: "#fff",
  fontWeight: 700,
  fontSize: "14px",
  cursor: "pointer",
};
