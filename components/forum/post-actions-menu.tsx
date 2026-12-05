"use client";

import { useEffect, useRef, useState } from "react";

type Props = {
  onReport?: () => void;
  onDelete?: () => void;
  isDeleting?: boolean;
};

export default function PostActionsMenu({ onReport, onDelete, isDeleting }: Props) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onOutsideClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", onOutsideClick);
    return () => document.removeEventListener("mousedown", onOutsideClick);
  }, [open]);

  if (!onReport && !onDelete) return null;

  return (
    <div ref={ref} style={{ position: "relative", display: "inline-block" }}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Actions"
        title="Actions"
        style={{
          background: open ? "rgba(100,116,139,0.08)" : "transparent",
          border: "1px solid rgba(100,116,139,0.18)",
          borderRadius: "8px",
          padding: "5px 11px",
          cursor: "pointer",
          color: "#94a3b8",
          fontSize: "15px",
          letterSpacing: "2px",
          lineHeight: 1,
          transition: "background 0.1s",
        }}
      >
        •••
      </button>

      {open && (
        <div
          style={{
            position: "absolute",
            right: 0,
            top: "calc(100% + 6px)",
            background: "#fff",
            borderRadius: "12px",
            boxShadow: "0 6px 24px rgba(29,47,106,0.13)",
            border: "1px solid rgba(134,98,175,0.12)",
            zIndex: 30,
            minWidth: "160px",
            overflow: "hidden",
          }}
        >
          {onReport && (
            <button
              type="button"
              onClick={() => { setOpen(false); onReport(); }}
              style={{
                display: "block",
                width: "100%",
                textAlign: "left",
                padding: "10px 16px",
                background: "transparent",
                border: "none",
                borderBottom: onDelete ? "1px solid rgba(100,116,139,0.08)" : "none",
                cursor: "pointer",
                fontSize: "13px",
                color: "#b45309",
                fontWeight: 600,
              }}
            >
              ⚑ Signaler
            </button>
          )}
          {onDelete && (
            <button
              type="button"
              onClick={() => { setOpen(false); if (!isDeleting) onDelete(); }}
              disabled={isDeleting}
              style={{
                display: "block",
                width: "100%",
                textAlign: "left",
                padding: "10px 16px",
                background: "transparent",
                border: "none",
                cursor: isDeleting ? "default" : "pointer",
                fontSize: "13px",
                color: isDeleting ? "#94a3b8" : "#c0392b",
                fontWeight: 600,
              }}
            >
              {isDeleting ? "Suppression…" : "Supprimer"}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
