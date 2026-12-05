import type { SymbolId } from "@/lib/coloriages/types";

type ColoriageSymbolProps = {
  id: SymbolId;
  size?: number;
};

export function ColoriageSymbol({ id, size = 18 }: ColoriageSymbolProps) {
  const common = {
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinejoin: "round" as const,
    strokeLinecap: "round" as const,
  };

  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      {id === "circle" ? <circle cx="12" cy="12" r="7" {...common} /> : null}
      {id === "square" ? (
        <rect x="5.5" y="5.5" width="13" height="13" rx="1.2" {...common} />
      ) : null}
      {id === "triangle" ? <path d="M12 4.5 L20 19 H4 Z" {...common} /> : null}
      {id === "diamond" ? <path d="M12 3.5 L20.5 12 L12 20.5 L3.5 12 Z" {...common} /> : null}
      {id === "star" ? (
        <path
          d="M12 3.2 L14.4 8.6 L20.3 9.1 L15.8 13.1 L17.2 18.8 L12 15.8 L6.8 18.8 L8.2 13.1 L3.7 9.1 L9.6 8.6 Z"
          {...common}
        />
      ) : null}
      {id === "heart" ? (
        <path
          d="M12 19.5 C7 16 4.5 13.2 4.5 10.2 C4.5 8 6.2 6.4 8.2 6.4 C9.6 6.4 10.8 7.1 12 8.6 C13.2 7.1 14.4 6.4 15.8 6.4 C17.8 6.4 19.5 8 19.5 10.2 C19.5 13.2 17 16 12 19.5 Z"
          {...common}
        />
      ) : null}
      {id === "plus" ? <path d="M12 4.5 V19.5 M4.5 12 H19.5" {...common} /> : null}
      {id === "drop" ? (
        <path
          d="M12 3.5 C12 3.5 6.2 10 6.2 14.2 A5.8 5.8 0 0 0 17.8 14.2 C17.8 10 12 3.5 12 3.5 Z"
          {...common}
        />
      ) : null}
    </svg>
  );
}
