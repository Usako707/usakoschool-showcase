"use client";

import { useEffect, useState } from "react";
import { Document, Page, pdfjs } from "react-pdf";
import "react-pdf/dist/Page/AnnotationLayer.css";
import "react-pdf/dist/Page/TextLayer.css";

pdfjs.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`;

type Props = {
  downloadUrl: string;
};

export default function PdfViewer({ downloadUrl }: Props) {
  const [pdfData, setPdfData] = useState<ArrayBuffer | null>(null);
  const [numPages, setNumPages] = useState<number | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [loadError, setLoadError] = useState(false);
  const [loadedUrl, setLoadedUrl] = useState<string | null>(null);
  const [containerWidth, setContainerWidth] = useState(600);
  const ready = loadedUrl === downloadUrl;

  useEffect(() => {
    let cancelled = false;

    fetch(downloadUrl, { credentials: "include" })
      .then((response) => {
        if (!response.ok) {
          throw new Error("fetch failed");
        }
        return response.arrayBuffer();
      })
      .then((data) => {
        if (cancelled) {
          return;
        }
        setPdfData(data);
        setNumPages(null);
        setCurrentPage(1);
        setLoadError(false);
        setLoadedUrl(downloadUrl);
      })
      .catch(() => {
        if (cancelled) {
          return;
        }
        setPdfData(null);
        setLoadError(true);
        setLoadedUrl(downloadUrl);
      });

    return () => {
      cancelled = true;
    };
  }, [downloadUrl]);

  useEffect(() => {
    function handleResize() {
      const el = document.getElementById("pdf-preview-container");
      if (el) setContainerWidth(Math.min(el.clientWidth - 2, 800));
    }
    handleResize();
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  if (ready && loadError) {
    return (
      <p style={{ fontSize: "13px", color: "#c0392b" }}>
        Impossible de charger l&apos;aperçu du PDF.
      </p>
    );
  }

  if (!ready || !pdfData) {
    return (
      <p style={{ fontSize: "13px", color: "#94a3b8" }}>Chargement du PDF…</p>
    );
  }

  return (
    <div id="pdf-preview-container" style={{ width: "100%" }}>
      <Document
        file={pdfData}
        onLoadSuccess={({ numPages: n }) => setNumPages(n)}
        onLoadError={() => setLoadError(true)}
        loading={
          <p style={{ fontSize: "13px", color: "#94a3b8" }}>
            Chargement…
          </p>
        }
      >
        <Page
          pageNumber={currentPage}
          width={containerWidth}
          renderAnnotationLayer
          renderTextLayer
        />
      </Document>

      {numPages !== null && numPages > 1 && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: "16px",
            marginTop: "12px",
          }}
        >
          <button
            type="button"
            onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
            disabled={currentPage <= 1}
            style={{
              background: "rgba(134,98,175,0.1)",
              border: "none",
              borderRadius: "8px",
              padding: "6px 14px",
              cursor: currentPage <= 1 ? "default" : "pointer",
              color: currentPage <= 1 ? "#94a3b8" : "#6b4d91",
              fontWeight: 600,
              fontSize: "13px",
            }}
          >
            ←
          </button>
          <span style={{ fontSize: "13px", color: "#64748b" }}>
            Page {currentPage} / {numPages}
          </span>
          <button
            type="button"
            onClick={() => setCurrentPage((p) => Math.min(numPages, p + 1))}
            disabled={currentPage >= numPages}
            style={{
              background: "rgba(134,98,175,0.1)",
              border: "none",
              borderRadius: "8px",
              padding: "6px 14px",
              cursor: currentPage >= numPages ? "default" : "pointer",
              color: currentPage >= numPages ? "#94a3b8" : "#6b4d91",
              fontWeight: 600,
              fontSize: "13px",
            }}
          >
            →
          </button>
        </div>
      )}
    </div>
  );
}
