"use client";

import { useRef, useState, type KeyboardEvent, type TouchEvent } from "react";

type PreviewCarouselProps = {
  images: string[];
  label: string;
};

const arrowStyle = {
  position: "absolute" as const,
  top: "50%",
  transform: "translateY(-50%)",
  width: "32px",
  height: "32px",
  borderRadius: "999px",
  border: "1px solid rgba(134,98,175,0.25)",
  background: "rgba(255,255,255,0.92)",
  color: "#6b4d91",
  fontSize: "18px",
  lineHeight: 1,
  cursor: "pointer",
  boxShadow: "0 2px 8px rgba(29,47,106,0.12)",
};

// Petit carrousel d'aperçus : glisser au doigt, flèches, points et clavier.
export function PreviewCarousel({ images, label }: PreviewCarouselProps) {
  const [index, setIndex] = useState(0);
  const touchStart = useRef<number | null>(null);
  const count = images.length;

  const go = (next: number) => {
    if (count > 0) setIndex((next + count) % count);
  };

  const onTouchStart = (event: TouchEvent) => {
    touchStart.current = event.touches[0]?.clientX ?? null;
  };

  const onTouchEnd = (event: TouchEvent) => {
    if (touchStart.current === null) return;
    const delta = (event.changedTouches[0]?.clientX ?? touchStart.current) - touchStart.current;
    touchStart.current = null;
    if (Math.abs(delta) < 40) return;
    go(delta < 0 ? index + 1 : index - 1);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "ArrowRight") go(index + 1);
    if (event.key === "ArrowLeft") go(index - 1);
  };

  if (count === 0) {
    return (
      <div
        role="img"
        aria-label={`Aperçu à venir pour le pack ${label}`}
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          borderRadius: "12px",
          background: "#f8f6fc",
          aspectRatio: "1 / 1",
          color: "#8662af",
          fontSize: "14px",
          fontWeight: 700,
        }}
      >
        Aperçu à venir
      </div>
    );
  }

  return (
    <div
      role="region"
      aria-roledescription="carrousel"
      aria-label={`Aperçus du pack ${label}`}
      tabIndex={0}
      onKeyDown={onKeyDown}
      style={{ position: "relative", outlineOffset: "2px" }}
    >
      <div
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
        style={{
          overflow: "hidden",
          borderRadius: "12px",
          background: "#f8f6fc",
          aspectRatio: "1 / 1",
          touchAction: "pan-y",
        }}
      >
        <div
          style={{
            display: "flex",
            height: "100%",
            transform: `translateX(-${index * 100}%)`,
            transition: "transform 250ms ease",
          }}
        >
          {images.map((src, i) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={src}
              src={src}
              alt={`Aperçu ${i + 1} sur ${count} du pack ${label}`}
              aria-hidden={i !== index}
              loading={i === 0 ? "eager" : "lazy"}
              draggable={false}
              style={{ flex: "0 0 100%", width: "100%", height: "100%", objectFit: "contain" }}
            />
          ))}
        </div>
      </div>

      {count > 1 ? (
        <>
          <button
            type="button"
            aria-label="Aperçu précédent"
            onClick={() => go(index - 1)}
            style={{ ...arrowStyle, left: "6px" }}
          >
            ‹
          </button>
          <button
            type="button"
            aria-label="Aperçu suivant"
            onClick={() => go(index + 1)}
            style={{ ...arrowStyle, right: "6px" }}
          >
            ›
          </button>
          <div style={{ display: "flex", justifyContent: "center", gap: "6px", marginTop: "8px" }}>
            {images.map((src, i) => (
              <button
                key={src}
                type="button"
                aria-label={`Voir l'aperçu ${i + 1}`}
                aria-current={i === index ? "true" : undefined}
                onClick={() => go(i)}
                style={{
                  width: "8px",
                  height: "8px",
                  padding: 0,
                  borderRadius: "999px",
                  border: "none",
                  background: i === index ? "#8662af" : "rgba(134,98,175,0.25)",
                  cursor: "pointer",
                }}
              />
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
}
