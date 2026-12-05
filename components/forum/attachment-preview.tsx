"use client";

import dynamic from "next/dynamic";

const PdfViewer = dynamic(() => import("./pdf-viewer"), {
  ssr: false,
  loading: () => (
    <p style={{ fontSize: "13px", color: "#94a3b8" }}>Chargement du PDF…</p>
  ),
});

type Props = {
  topicSlug: string;
  fileType: "pdf" | "image" | "zip" | null;
  fileName: string | null;
};

export default function AttachmentPreview({ topicSlug, fileType, fileName }: Props) {
  const downloadUrl = `/api/forum/topics/${encodeURIComponent(topicSlug)}/download`;

  if (fileType === "image") {
    return (
      <img
        src={downloadUrl}
        alt={fileName ?? "Image jointe"}
        style={{
          maxWidth: "100%",
          borderRadius: "8px",
          display: "block",
        }}
      />
    );
  }

  if (fileType === "pdf") {
    return <PdfViewer downloadUrl={downloadUrl} />;
  }

  return null;
}
