"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";

import { canAccessTeacherArea } from "@/lib/access-policy";

type AuthUser = {
  id: string;
  email: string;
  role: "teacher" | "parent" | "admin";
};

type TrombinoImage = {
  id: string;
  fileName: string;
  objectUrl: string;
};

type TrombinoSlot = {
  id: string;
  index: number;
  imageId: string | null;
  firstName: string;
  lastName: string;
  sentence: string;
};

const BASE_SLOT_COUNT = 8;
const IMAGE_TRANSFER_TYPE = "application/x-usako-trombino-image-id";
const SENTENCE_TRANSFER_TYPE = "application/x-usako-trombino-sentence-slot";

const RANDOM_NAMES = ["Élise", "Léa", "Noé", "Anaïs", "Émile", "Maël", "Zoé", "Sacha"];
const RANDOM_VERBS = ["observe", "écoute", "écrit", "révise", "dessine", "joue", "compte", "nage"];
const RANDOM_COMPLEMENTS = [
  "dans la classe",
  "dans la cour",
  "avec ses amis",
  "avec la maîtresse",
  "près de la bibliothèque",
  "dans la piscine",
  "sur le tapis",
  "dans le jardin",
];

function createInitialSlot(index: number): TrombinoSlot {
  return {
    id: `slot-${index + 1}`,
    index: index + 1,
    imageId: null,
    firstName: "",
    lastName: "",
    sentence: "",
  };
}

function reindexSlots(slots: TrombinoSlot[]): TrombinoSlot[] {
  return slots.map((slot, index) => ({ ...slot, index: index + 1 }));
}

function normalizeFirstName(rawValue: string): string {
  const compacted = rawValue.trim().replace(/\s+/g, " ");
  if (!compacted) {
    return "";
  }

  const lower = compacted.toLocaleLowerCase("fr-FR");
  return lower.charAt(0).toLocaleUpperCase("fr-FR") + lower.slice(1);
}

function normalizeLastName(rawValue: string): string {
  return normalizeFirstName(rawValue);
}

function normalizeSentence(rawValue: string): string {
  const compacted = rawValue.trim().replace(/\s+/g, " ");
  if (!compacted) {
    return "";
  }

  const withUppercase = compacted.charAt(0).toLocaleUpperCase("fr-FR") + compacted.slice(1);
  return /[.!?]$/.test(withUppercase) ? withUppercase : `${withUppercase}.`;
}

function randomSentence(): string {
  const randomName = RANDOM_NAMES[Math.floor(Math.random() * RANDOM_NAMES.length)];
  const randomVerb = RANDOM_VERBS[Math.floor(Math.random() * RANDOM_VERBS.length)];
  const randomComplement = RANDOM_COMPLEMENTS[Math.floor(Math.random() * RANDOM_COMPLEMENTS.length)];
  return `${randomName} ${randomVerb} ${randomComplement}.`;
}

function createLocalId() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }

  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function formatDateToken(value: Date) {
  const year = value.getFullYear();
  const month = `${value.getMonth() + 1}`.padStart(2, "0");
  const day = `${value.getDate()}`.padStart(2, "0");
  const hours = `${value.getHours()}`.padStart(2, "0");
  const minutes = `${value.getMinutes()}`.padStart(2, "0");
  return `${year}${month}${day}_${hours}${minutes}`;
}

function slotHasTrombiContent(slot: TrombinoSlot) {
  return Boolean(slot.imageId) || Boolean(slot.firstName.trim()) || Boolean(slot.sentence.trim());
}

function slotHasPorteManteauContent(slot: TrombinoSlot) {
  return Boolean(slot.firstName.trim());
}

type CoverFrame = {
  width: number;
  height: number;
};

// Recadrage type object-fit: cover. On garde le centre et on coupe le surplus
// pour que la photo remplisse le cadre, sans bandes blanches.
function coverSourceRect(imageWidth: number, imageHeight: number, frameWidth: number, frameHeight: number) {
  const safeImageWidth = Math.max(1, imageWidth);
  const safeImageHeight = Math.max(1, imageHeight);
  const frameRatio = Math.max(0.01, frameWidth) / Math.max(0.01, frameHeight);
  const imageRatio = safeImageWidth / safeImageHeight;

  if (imageRatio > frameRatio) {
    const cropWidth = safeImageHeight * frameRatio;
    return {
      sx: (safeImageWidth - cropWidth) / 2,
      sy: 0,
      sw: cropWidth,
      sh: safeImageHeight,
    };
  }

  const cropHeight = safeImageWidth / frameRatio;
  return {
    sx: 0,
    sy: (safeImageHeight - cropHeight) / 2,
    sw: safeImageWidth,
    sh: cropHeight,
  };
}

async function objectUrlToJpegDataUrl(objectUrl: string, frame?: CoverFrame) {
  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const nextImage = new window.Image();
    nextImage.onload = () => resolve(nextImage);
    nextImage.onerror = () => reject(new Error("Impossible de charger l'image."));
    nextImage.src = objectUrl;
  });

  const canvas = document.createElement("canvas");
  const crop =
    frame && frame.width > 0 && frame.height > 0
      ? coverSourceRect(image.naturalWidth, image.naturalHeight, frame.width, frame.height)
      : null;

  canvas.width = Math.max(1, Math.round(crop ? crop.sw : image.naturalWidth));
  canvas.height = Math.max(1, Math.round(crop ? crop.sh : image.naturalHeight));

  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("Impossible de préparer l'image pour le PDF.");
  }

  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  if (crop) {
    context.drawImage(image, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, canvas.width, canvas.height);
  } else {
    context.drawImage(image, 0, 0);
  }

  return {
    dataUrl: canvas.toDataURL("image/jpeg", 0.9),
    width: canvas.width,
    height: canvas.height,
  };
}

export default function TeacherTrombinoscopePage() {
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [status, setStatus] = useState("Chargement...");

  const [images, setImages] = useState<TrombinoImage[]>([]);
  const [slots, setSlots] = useState<TrombinoSlot[]>(() =>
    Array.from({ length: BASE_SLOT_COUNT }, (_, index) => createInitialSlot(index)),
  );
  const [selectedSlotId, setSelectedSlotId] = useState<string>("slot-1");
  const [firstNameDraft, setFirstNameDraft] = useState("");
  const [lastNameDraft, setLastNameDraft] = useState("");
  const [sentenceDraft, setSentenceDraft] = useState("");

  const [isUploadDragOver, setIsUploadDragOver] = useState(false);
  const [dragOverImageSlotId, setDragOverImageSlotId] = useState<string | null>(null);
  const [dragOverSentenceSlotId, setDragOverSentenceSlotId] = useState<string | null>(null);

  const [isRefreshingPdfPreview, setIsRefreshingPdfPreview] = useState(false);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);
  const [isDownloadingPorteManteau, setIsDownloadingPorteManteau] = useState(false);
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const objectUrlsRef = useRef<Set<string>>(new Set());
  const nextSlotNumberRef = useRef(BASE_SLOT_COUNT + 1);

  const canManage = useMemo(() => (user ? canAccessTeacherArea(user.role) : false), [user]);

  const imageById = useMemo(() => {
    return new Map(images.map((image) => [image.id, image]));
  }, [images]);

  const selectedSlot = useMemo(() => {
    return slots.find((slot) => slot.id === selectedSlotId) ?? slots[0] ?? null;
  }, [selectedSlotId, slots]);

  const usedImageIds = useMemo(() => {
    return new Set(slots.map((slot) => slot.imageId).filter((imageId): imageId is string => Boolean(imageId)));
  }, [slots]);

  const imageUsageCount = useMemo(() => {
    return slots.reduce((count, slot) => (slot.imageId ? count + 1 : count), 0);
  }, [slots]);

  const firstNameUsageCount = useMemo(() => {
    return slots.reduce((count, slot) => (slot.firstName.trim() ? count + 1 : count), 0);
  }, [slots]);

  const sentenceUsageCount = useMemo(() => {
    return slots.reduce((count, slot) => (slot.sentence.trim() ? count + 1 : count), 0);
  }, [slots]);

  const hasTrombiExport = useMemo(() => slots.some(slotHasTrombiContent), [slots]);
  const hasPorteManteauExport = useMemo(() => slots.some(slotHasPorteManteauContent), [slots]);

  const revokeObjectUrl = useCallback((url: string) => {
    if (!objectUrlsRef.current.has(url)) {
      return;
    }

    objectUrlsRef.current.delete(url);
    URL.revokeObjectURL(url);
  }, []);

  const addImageFiles = useCallback(
    (incomingFiles: File[]) => {
      const accepted = incomingFiles.filter((file) => file.type.startsWith("image/"));
      if (accepted.length === 0) {
        setStatus("Aucune image valide détectée. Utilise JPG, PNG, WEBP ou GIF.");
        return;
      }

      const nextImages = accepted.map((file) => {
        const objectUrl = URL.createObjectURL(file);
        objectUrlsRef.current.add(objectUrl);

        return {
          id: createLocalId(),
          fileName: file.name,
          objectUrl,
        };
      });

      setImages((previous) => [...nextImages, ...previous]);
      setStatus(`${nextImages.length} image(s) ajoutée(s) localement. Rien n'est envoyé au serveur.`);
    },
    [],
  );

  const removeImage = useCallback(
    (imageId: string) => {
      setImages((previous) => {
        const target = previous.find((image) => image.id === imageId);
        if (!target) {
          return previous;
        }

        revokeObjectUrl(target.objectUrl);
        return previous.filter((image) => image.id !== imageId);
      });

      setSlots((previous) =>
        previous.map((slot) => (slot.imageId === imageId ? { ...slot, imageId: null } : slot)),
      );
      setStatus("Image retirée du trombinoscope.");
    },
    [revokeObjectUrl],
  );

  const clearAllLocalImages = useCallback(() => {
    setImages((previous) => {
      for (const image of previous) {
        revokeObjectUrl(image.objectUrl);
      }
      return [];
    });
    setSlots((previous) => previous.map((slot) => ({ ...slot, imageId: null })));
    setStatus("Toutes les images locales ont été supprimées.");
  }, [revokeObjectUrl]);

  const assignImageToSlot = useCallback((slotId: string, imageId: string) => {
    setSlots((previous) =>
      previous.map((slot) => (slot.id === slotId ? { ...slot, imageId } : slot)),
    );
  }, []);

  const clearSlotImage = useCallback((slotId: string) => {
    setSlots((previous) =>
      previous.map((slot) => (slot.id === slotId ? { ...slot, imageId: null } : slot)),
    );
  }, []);

  const clearSlotFirstName = useCallback((slotId: string) => {
    setSlots((previous) =>
      previous.map((slot) => (slot.id === slotId ? { ...slot, firstName: "" } : slot)),
    );
  }, []);

  const clearSlotLastName = useCallback((slotId: string) => {
    setSlots((previous) =>
      previous.map((slot) => (slot.id === slotId ? { ...slot, lastName: "" } : slot)),
    );
  }, []);

  const clearSlotSentence = useCallback((slotId: string) => {
    setSlots((previous) =>
      previous.map((slot) => (slot.id === slotId ? { ...slot, sentence: "" } : slot)),
    );
  }, []);

  const addSlot = useCallback(() => {
    const nextId = `slot-${nextSlotNumberRef.current}`;
    nextSlotNumberRef.current += 1;

    setSlots((previous) => [
      ...previous,
      {
        id: nextId,
        index: previous.length + 1,
        imageId: null,
        firstName: "",
        lastName: "",
        sentence: "",
      },
    ]);
    setStatus("Emplacement ajouté au trombinoscope.");
  }, []);

  const removeLastSlot = useCallback(() => {
    setSlots((previous) => {
      if (previous.length <= BASE_SLOT_COUNT) {
        return previous;
      }

      const removedSlot = previous[previous.length - 1];
      const nextSlots = reindexSlots(previous.slice(0, -1));

      setSelectedSlotId((currentSelectedId) =>
        currentSelectedId === removedSlot.id ? (nextSlots[nextSlots.length - 1]?.id ?? "") : currentSelectedId,
      );

      return nextSlots;
    });
    setStatus("Dernier emplacement retiré.");
  }, []);

  const applyFirstNameToSelectedSlot = useCallback(() => {
    if (!selectedSlot) {
      setStatus("Sélectionne un emplacement avant de valider le prénom.");
      return;
    }

    const normalized = normalizeFirstName(firstNameDraft);
    if (!normalized) {
      setStatus("Écris un prénom avant validation.");
      return;
    }

    const normalizedLastName = normalizeLastName(lastNameDraft);
    setSlots((previous) =>
      previous.map((slot) =>
        slot.id === selectedSlot.id
          ? { ...slot, firstName: normalized, lastName: normalizedLastName }
          : slot,
      ),
    );
    setFirstNameDraft(normalized);
    setLastNameDraft(normalizedLastName);
    setStatus(
      normalizedLastName
        ? `Prénom et nom assignés à l'emplacement No ${selectedSlot.index}.`
        : `Prénom assigné à l'emplacement No ${selectedSlot.index}.`,
    );
  }, [firstNameDraft, lastNameDraft, selectedSlot]);

  const applySentenceToSelectedSlot = useCallback(() => {
    if (!selectedSlot) {
      setStatus("Sélectionne un emplacement avant de valider la phrase.");
      return;
    }

    const normalized = normalizeSentence(sentenceDraft);
    if (!normalized) {
      setStatus("Écris une phrase avant validation.");
      return;
    }

    setSlots((previous) =>
      previous.map((slot) => (slot.id === selectedSlot.id ? { ...slot, sentence: normalized } : slot)),
    );
    setSentenceDraft(normalized);
    setStatus(`Phrase assignée à l'emplacement No ${selectedSlot.index}.`);
  }, [selectedSlot, sentenceDraft]);

  const generateSentenceForDraft = useCallback(() => {
    const normalizedName = normalizeFirstName(firstNameDraft);
    const nameToUse = normalizedName || RANDOM_NAMES[Math.floor(Math.random() * RANDOM_NAMES.length)];
    const randomVerb = RANDOM_VERBS[Math.floor(Math.random() * RANDOM_VERBS.length)];
    const randomComplement = RANDOM_COMPLEMENTS[Math.floor(Math.random() * RANDOM_COMPLEMENTS.length)];
    const phrase = `${nameToUse} ${randomVerb} ${randomComplement}.`;
    setSentenceDraft(phrase);
    setStatus("Phrase aléatoire générée avec accents.");
  }, [firstNameDraft]);

  const moveSentenceBetweenSlots = useCallback((sourceSlotId: string, targetSlotId: string) => {
    if (!sourceSlotId || !targetSlotId || sourceSlotId === targetSlotId) {
      return;
    }

    setSlots((previous) => {
      const sourceSlot = previous.find((slot) => slot.id === sourceSlotId);
      const targetSlot = previous.find((slot) => slot.id === targetSlotId);

      if (!sourceSlot || !targetSlot || !sourceSlot.sentence) {
        return previous;
      }

      const sourceSentence = sourceSlot.sentence;
      const targetSentence = targetSlot.sentence;

      return previous.map((slot) => {
        if (slot.id === sourceSlotId) {
          return { ...slot, sentence: targetSentence };
        }

        if (slot.id === targetSlotId) {
          return { ...slot, sentence: sourceSentence };
        }

        return slot;
      });
    });

    setStatus("Phrase déplacée entre les emplacements.");
  }, []);

  const buildPdfBlob = useCallback(async () => {
    const [{ jsPDF }] = await Promise.all([import("jspdf")]);
    const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
    const slotsForPdf = slots.filter(slotHasTrombiContent);

    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const marginX = 11;
    const marginTop = 12;
    const marginBottom = 12;
    const columns = 2;
    const rows = 3;
    const columnGap = 8;
    const rowGap = 8;
    const gridTop = marginTop + 14;
    const availableGridHeight = pageHeight - gridTop - marginBottom;
    const cardHeight = (availableGridHeight - rowGap * (rows - 1)) / rows;
    const fullCardWidth = (pageWidth - marginX * 2 - columnGap * (columns - 1)) / columns;
    const cardWidth = fullCardWidth * (2 / 3);
    const slotPhotoW = Math.min(cardWidth - 12, 34);
    const slotPhotoH = slotPhotoW * (4 / 3);
    const gridStartX =
      marginX + (pageWidth - marginX * 2 - (cardWidth * columns + columnGap * (columns - 1))) / 2;
    const cardsPerPage = columns * rows;
    const totalPages = Math.max(1, Math.ceil(Math.max(slotsForPdf.length, 1) / cardsPerPage));
    const COLOR_VIOLET: readonly [number, number, number] = [110, 60, 154];
    const COLOR_GOLD: readonly [number, number, number] = [200, 162, 93];
    const COLOR_TEXT_MAIN: readonly [number, number, number] = [63, 43, 97];
    const COLOR_TEXT_SOFT: readonly [number, number, number] = [105, 86, 63];

    const uniqueImageIds = Array.from(
      new Set(slotsForPdf.map((slot) => slot.imageId).filter((imageId): imageId is string => Boolean(imageId))),
    );
    const imageDataById = new Map<string, { dataUrl: string; width: number; height: number }>();
    const pdfWithTransparency = pdf as unknown as {
      GState?: new (parameters: { opacity?: number; "stroke-opacity"?: number }) => unknown;
      setGState?: (gState: unknown) => void;
    };

    for (const imageId of uniqueImageIds) {
      const targetImage = imageById.get(imageId);
      if (!targetImage) {
        continue;
      }

      try {
        const imagePayload = await objectUrlToJpegDataUrl(targetImage.objectUrl, {
          width: slotPhotoW,
          height: slotPhotoH,
        });
        imageDataById.set(imageId, imagePayload);
      } catch {
        continue;
      }
    }

    const setPdfOpacity = (opacity: number) => {
      if (!pdfWithTransparency.GState || !pdfWithTransparency.setGState) {
        return false;
      }

      try {
        const state = new pdfWithTransparency.GState({
          opacity,
          "stroke-opacity": 1,
        });
        pdfWithTransparency.setGState(state);
        return true;
      } catch {
        return false;
      }
    };

    function drawPageFrame(pageNumber: number) {
      pdf.setFillColor(249, 246, 255);
      pdf.roundedRect(11, 11, pageWidth - 22, 14, 1.6, 1.6, "F");

      pdf.setDrawColor(...COLOR_VIOLET);
      pdf.setLineWidth(0.34);
      pdf.roundedRect(8, 8, pageWidth - 16, pageHeight - 16, 2, 2);

      pdf.setDrawColor(...COLOR_GOLD);
      pdf.setLineWidth(0.16);
      pdf.roundedRect(9.8, 9.8, pageWidth - 19.6, pageHeight - 19.6, 1.8, 1.8);

      pdf.setFillColor(...COLOR_GOLD);
      pdf.triangle(8, 8, 11, 8, 8, 11, "F");
      pdf.triangle(pageWidth - 8, 8, pageWidth - 11, 8, pageWidth - 8, 11, "F");
      pdf.triangle(8, pageHeight - 8, 11, pageHeight - 8, 8, pageHeight - 11, "F");
      pdf.triangle(
        pageWidth - 8,
        pageHeight - 8,
        pageWidth - 11,
        pageHeight - 8,
        pageWidth - 8,
        pageHeight - 11,
        "F",
      );

      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(14);
      pdf.setTextColor(...COLOR_TEXT_MAIN);
      const titleY = marginTop + 4.8;
      pdf.text("Trombinoscope de classe", marginX, titleY);

      pdf.setDrawColor(...COLOR_GOLD);
      pdf.setLineWidth(0.24);
      pdf.line(marginX, titleY + 2.7, pageWidth - marginX, titleY + 2.7);
    }

    const drawSlotCard = (slot: TrombinoSlot, positionInPage: number) => {
      const row = Math.floor(positionInPage / columns);
      const column = positionInPage % columns;
      const x = gridStartX + column * (cardWidth + columnGap);
      const y = gridTop + row * (cardHeight + rowGap);

      const imageW = slotPhotoW;
      const imageH = slotPhotoH;
      const imageX = x + (cardWidth - imageW) / 2;
      const imageY = y + 6;

      const nameBoxW = cardWidth - 8;
      const hasLastName = Boolean(slot.lastName.trim());
      const nameBoxH = hasLastName ? 10.4 : 6.6;
      const nameOverlap = nameBoxH * 0.52;
      const nameBoxX = x + 4;
      const nameBoxY = imageY + imageH - nameOverlap;

      const sentenceX = x + 4;
      const sentenceY = nameBoxY + nameBoxH + 1.4;
      const sentenceW = cardWidth - 8;
      const sentenceH = Math.max(8, cardHeight - (sentenceY - y) - 3);

      pdf.setFillColor(255, 255, 255);
      pdf.roundedRect(x + 0.15, y + 0.15, cardWidth - 0.3, cardHeight - 0.3, 1.9, 1.9, "F");

      pdf.setDrawColor(...COLOR_VIOLET);
      pdf.setLineWidth(0.22);
      pdf.roundedRect(x, y, cardWidth, cardHeight, 2, 2);

      pdf.setDrawColor(...COLOR_GOLD);
      pdf.setLineWidth(0.18);
      pdf.roundedRect(x + 0.8, y + 0.8, cardWidth - 1.6, cardHeight - 1.6, 1.6, 1.6);

      pdf.setFillColor(251, 247, 255);
      pdf.roundedRect(imageX, imageY, imageW, imageH, 1.2, 1.2, "F");

      const imageData = slot.imageId ? imageDataById.get(slot.imageId) : undefined;
      if (imageData) {
        pdf.addImage(imageData.dataUrl, "JPEG", imageX, imageY, imageW, imageH);
      } else {
        pdf.setFont("helvetica", "normal");
        pdf.setFontSize(8.2);
        pdf.setTextColor(...COLOR_TEXT_SOFT);
        pdf.text("Photo à placer", imageX + imageW / 2, imageY + imageH / 2, { align: "center" });
      }

      const appliedNameTransparency = setPdfOpacity(0.68);
      pdf.setFillColor(255, 251, 244);
      pdf.roundedRect(nameBoxX, nameBoxY, nameBoxW, nameBoxH, 1.2, 1.2, "F");
      if (appliedNameTransparency) {
        setPdfOpacity(1);
      }
      pdf.setDrawColor(...COLOR_GOLD);
      pdf.setLineWidth(0.16);
      pdf.roundedRect(nameBoxX, nameBoxY, nameBoxW, nameBoxH, 1.2, 1.2);

      const hasFirstName = Boolean(slot.firstName.trim());
      if (hasFirstName && hasLastName) {
        pdf.setTextColor(...COLOR_TEXT_MAIN);
        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(7.6);
        pdf.text(slot.firstName, nameBoxX + nameBoxW / 2, nameBoxY + nameBoxH / 2 - 1.7, {
          align: "center",
          baseline: "middle",
          maxWidth: nameBoxW - 3,
        });
        pdf.setFont("helvetica", "normal");
        pdf.setFontSize(6.8);
        pdf.text(slot.lastName, nameBoxX + nameBoxW / 2, nameBoxY + nameBoxH / 2 + 1.9, {
          align: "center",
          baseline: "middle",
          maxWidth: nameBoxW - 3,
        });
      } else if (hasFirstName) {
        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(8.3);
        pdf.setTextColor(...COLOR_TEXT_MAIN);
        pdf.text(slot.firstName, nameBoxX + nameBoxW / 2, nameBoxY + nameBoxH / 2, {
          align: "center",
          baseline: "middle",
          maxWidth: nameBoxW - 3,
        });
      }

      pdf.setFillColor(255, 252, 246);
      pdf.roundedRect(sentenceX, sentenceY, sentenceW, sentenceH, 1.2, 1.2, "F");
      pdf.setDrawColor(...COLOR_GOLD);
      pdf.setLineWidth(0.16);
      pdf.roundedRect(sentenceX, sentenceY, sentenceW, sentenceH, 1.2, 1.2);

      const hasSentence = Boolean(slot.sentence.trim());
      if (hasSentence) {
        const maxLines = Math.max(1, Math.min(3, Math.floor((sentenceH - 2) / 3.6)));
        const lines = pdf.splitTextToSize(slot.sentence, sentenceW - 3).slice(0, maxLines);
        pdf.setFont("helvetica", "normal");
        pdf.setFontSize(7.8);
        pdf.setTextColor(...COLOR_TEXT_MAIN);
        const lineHeightMm = 7.8 * 0.352778 * 1.15;
        const totalTextHeight = lines.length * lineHeightMm;
        const startY = sentenceY + (sentenceH - totalTextHeight) / 2;

        lines.forEach((line: string, lineIndex: number) => {
          pdf.text(line, sentenceX + sentenceW / 2, startY + lineIndex * lineHeightMm, {
            align: "center",
            baseline: "top",
            maxWidth: sentenceW - 3,
          });
        });
      }
    };

    if (slotsForPdf.length === 0) {
      drawPageFrame(1);
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(10);
      pdf.setTextColor(95, 75, 52);
      pdf.text("Aucun emplacement complété dans ce trombinoscope.", marginX, gridTop + 10);
      return pdf.output("blob");
    }

    for (let index = 0; index < slotsForPdf.length; index += 1) {
      if (index > 0 && index % cardsPerPage === 0) {
        pdf.addPage();
      }

      if (index % cardsPerPage === 0) {
        drawPageFrame(Math.floor(index / cardsPerPage) + 1);
      }

      drawSlotCard(slotsForPdf[index], index % cardsPerPage);
    }

    return pdf.output("blob");
  }, [imageById, slots]);

  const refreshPdfPreview = useCallback(async () => {
    if (!slots.some(slotHasTrombiContent)) {
      setStatus("Ajoute une photo, un prénom ou une phrase avant de générer le PDF.");
      return;
    }

    setIsRefreshingPdfPreview(true);
    setStatus("Actualisation de l'aperçu PDF...");

    try {
      const blob = await buildPdfBlob();
      const nextPreviewUrl = window.URL.createObjectURL(blob);
      setPdfPreviewUrl((previous) => {
        if (previous) {
          window.URL.revokeObjectURL(previous);
        }
        return nextPreviewUrl;
      });
      setStatus("Aperçu PDF mis à jour.");
    } catch {
      setStatus("Erreur pendant la génération de l'aperçu PDF.");
    } finally {
      setIsRefreshingPdfPreview(false);
    }
  }, [buildPdfBlob, slots]);

  const downloadPdf = useCallback(async () => {
    if (!slots.some(slotHasTrombiContent)) {
      setStatus("Ajoute une photo, un prénom ou une phrase avant de générer le PDF.");
      return;
    }

    setIsDownloadingPdf(true);
    setStatus("Génération du PDF...");

    try {
      const blob = await buildPdfBlob();
      const fileName = `trombinoscope_${formatDateToken(new Date())}.pdf`;
      const blobUrl = window.URL.createObjectURL(blob);

      const downloadLink = document.createElement("a");
      downloadLink.href = blobUrl;
      downloadLink.download = fileName;
      document.body.append(downloadLink);
      downloadLink.click();
      downloadLink.remove();
      window.URL.revokeObjectURL(blobUrl);

      setStatus(`PDF généré : ${fileName}`);
    } catch {
      setStatus("Erreur pendant la génération du PDF.");
    } finally {
      setIsDownloadingPdf(false);
    }
  }, [buildPdfBlob, slots]);

  // Etiquettes porte-manteau : une grande carte par eleve (prenom en grand,
  // photo optionnelle qui remplit la zone au-dessus du prenom). Format A4, 4 par page.
  const buildPorteManteauBlob = useCallback(async () => {
    const [{ jsPDF }] = await Promise.all([import("jspdf")]);
    const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
    const namedSlots = slots.filter(slotHasPorteManteauContent);

    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const marginX = 12;
    const marginTop = 14;
    const marginBottom = 12;
    const columns = 2;
    const rows = 2;
    const gapX = 8;
    const gapY = 8;
    const cardW = (pageWidth - marginX * 2 - gapX * (columns - 1)) / columns;
    const cardH = (pageHeight - marginTop - marginBottom - gapY * (rows - 1)) / rows;
    const cardsPerPage = columns * rows;
    // Zone photo : presque toute la carte au-dessus du prenom (le cadre rouge
    // des retours maitresses). La photo la recouvre en cover.
    const photoPadX = 7;
    const photoPadTop = 7;
    const nameBand = 32;
    const photoFrameW = cardW - photoPadX * 2;
    const photoFrameH = cardH - photoPadTop - nameBand;
    const COLOR_VIOLET: readonly [number, number, number] = [110, 60, 154];
    const COLOR_GOLD: readonly [number, number, number] = [200, 162, 93];
    const COLOR_TEXT_MAIN: readonly [number, number, number] = [63, 43, 97];

    const uniqueImageIds = Array.from(
      new Set(namedSlots.map((slot) => slot.imageId).filter((imageId): imageId is string => Boolean(imageId))),
    );
    const imageDataById = new Map<string, { dataUrl: string; width: number; height: number }>();
    for (const imageId of uniqueImageIds) {
      const targetImage = imageById.get(imageId);
      if (!targetImage) {
        continue;
      }
      try {
        imageDataById.set(
          imageId,
          await objectUrlToJpegDataUrl(targetImage.objectUrl, {
            width: photoFrameW,
            height: photoFrameH,
          }),
        );
      } catch {
        continue;
      }
    }

    if (namedSlots.length === 0) {
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(11);
      pdf.setTextColor(95, 75, 52);
      pdf.text("Ajoute au moins un prénom pour générer les étiquettes.", marginX, marginTop + 10);
      return pdf.output("blob");
    }

    const drawCard = (slot: TrombinoSlot, positionInPage: number) => {
      const row = Math.floor(positionInPage / columns);
      const column = positionInPage % columns;
      const x = marginX + column * (cardW + gapX);
      const y = marginTop + row * (cardH + gapY);

      pdf.setFillColor(249, 246, 255);
      pdf.roundedRect(x, y, cardW, cardH, 3, 3, "F");
      pdf.setDrawColor(...COLOR_VIOLET);
      pdf.setLineWidth(0.5);
      pdf.roundedRect(x, y, cardW, cardH, 3, 3);
      pdf.setDrawColor(...COLOR_GOLD);
      pdf.setLineWidth(0.25);
      pdf.roundedRect(x + 1.8, y + 1.8, cardW - 3.6, cardH - 3.6, 2.4, 2.4);

      let nameCenterY = y + cardH / 2;
      const imagePayload = slot.imageId ? imageDataById.get(slot.imageId) : null;
      if (imagePayload) {
        const photoX = x + photoPadX;
        const photoY = y + photoPadTop;
        pdf.addImage(imagePayload.dataUrl, "JPEG", photoX, photoY, photoFrameW, photoFrameH);
        nameCenterY = y + cardH - nameBand / 2;
      }

      const lastName = slot.lastName.trim();
      pdf.setTextColor(...COLOR_TEXT_MAIN);
      if (!lastName) {
        pdf.setFont("helvetica", "bold");
        let fontSize = 42;
        pdf.setFontSize(fontSize);
        while (fontSize > 14 && pdf.getTextWidth(slot.firstName) > cardW - 14) {
          fontSize -= 2;
          pdf.setFontSize(fontSize);
        }
        pdf.text(slot.firstName, x + cardW / 2, nameCenterY, {
          align: "center",
          baseline: "middle",
          maxWidth: cardW - 12,
        });
      } else {
        pdf.setFont("helvetica", "bold");
        let firstSize = 32;
        pdf.setFontSize(firstSize);
        while (firstSize > 14 && pdf.getTextWidth(slot.firstName) > cardW - 14) {
          firstSize -= 2;
          pdf.setFontSize(firstSize);
        }
        pdf.setFont("helvetica", "normal");
        let lastSize = 16;
        pdf.setFontSize(lastSize);
        while (lastSize > 10 && pdf.getTextWidth(lastName) > cardW - 14) {
          lastSize -= 1;
          pdf.setFontSize(lastSize);
        }
        const gap = 2.2;
        const firstOffset = lastSize * 0.18 + gap / 2;
        const lastOffset = firstSize * 0.18 + gap / 2;
        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(firstSize);
        pdf.text(slot.firstName, x + cardW / 2, nameCenterY - firstOffset, {
          align: "center",
          baseline: "middle",
          maxWidth: cardW - 12,
        });
        pdf.setFont("helvetica", "normal");
        pdf.setFontSize(lastSize);
        pdf.text(lastName, x + cardW / 2, nameCenterY + lastOffset, {
          align: "center",
          baseline: "middle",
          maxWidth: cardW - 12,
        });
      }
    };

    for (let index = 0; index < namedSlots.length; index += 1) {
      if (index > 0 && index % cardsPerPage === 0) {
        pdf.addPage();
      }
      drawCard(namedSlots[index], index % cardsPerPage);
    }

    return pdf.output("blob");
  }, [imageById, slots]);

  const downloadPorteManteau = useCallback(async () => {
    if (!slots.some(slotHasPorteManteauContent)) {
      setStatus("Ajoute au moins un prénom avant de générer les étiquettes.");
      return;
    }

    setIsDownloadingPorteManteau(true);
    setStatus("Génération des étiquettes porte-manteau...");

    try {
      const blob = await buildPorteManteauBlob();
      const fileName = `etiquettes_porte_manteau_${formatDateToken(new Date())}.pdf`;
      const blobUrl = window.URL.createObjectURL(blob);

      const downloadLink = document.createElement("a");
      downloadLink.href = blobUrl;
      downloadLink.download = fileName;
      document.body.append(downloadLink);
      downloadLink.click();
      downloadLink.remove();
      window.URL.revokeObjectURL(blobUrl);

      setStatus(`Étiquettes générées : ${fileName}`);
    } catch {
      setStatus("Erreur pendant la génération des étiquettes.");
    } finally {
      setIsDownloadingPorteManteau(false);
    }
  }, [buildPorteManteauBlob, slots]);

  useEffect(() => {
    async function loadContext() {
      try {
        const response = await fetch("/api/auth/me");
        const payload = (await response.json()) as { user: AuthUser | null };

        if (!payload.user) {
          setStatus("Session absente. Merci de te reconnecter.");
          router.replace("/teacher/login");
          return;
        }

        setUser(payload.user);
        setStatus("Crée ton trombinoscope en local.");
      } catch {
        setStatus("Impossible de vérifier la session.");
      }
    }

    void loadContext();
  }, [router]);

  useEffect(() => {
    const trackedObjectUrls = objectUrlsRef.current;

    return () => {
      for (const objectUrl of trackedObjectUrls) {
        URL.revokeObjectURL(objectUrl);
      }
      trackedObjectUrls.clear();
    };
  }, []);

  useEffect(() => {
    return () => {
      if (pdfPreviewUrl) {
        window.URL.revokeObjectURL(pdfPreviewUrl);
      }
    };
  }, [pdfPreviewUrl]);

  useEffect(() => {
    setFirstNameDraft(selectedSlot?.firstName ?? "");
    setLastNameDraft(selectedSlot?.lastName ?? "");
    setSentenceDraft(selectedSlot?.sentence ?? "");
  }, [selectedSlot?.id, selectedSlot?.firstName, selectedSlot?.lastName, selectedSlot?.sentence]);

  function onUploadInputChange(event: ChangeEvent<HTMLInputElement>) {
    const fileList = event.target.files;
    if (!fileList || fileList.length === 0) {
      return;
    }

    addImageFiles(Array.from(fileList));
    event.currentTarget.value = "";
  }

  if (!canManage) {
    return (
      <main className="w-full max-w-screen-2xl mx-auto px-4 py-8">
        <div
          className="rounded-[24px] border border-white/60 shadow-card"
          style={{
            background:
              "radial-gradient(circle at 14% 10%, rgba(255,255,255,0.55), transparent 32%), linear-gradient(150deg, rgba(249,253,255,0.97), rgba(235,245,255,0.97))",
            backdropFilter: "blur(8px)",
            padding: "40px 32px",
            display: "flex",
            flexDirection: "column",
            gap: "24px",
          }}
        >
          <div>
            <h1 className="font-title text-2xl font-bold" style={{ color: "#1c2857" }}>
              Créer un trombinoscope
            </h1>
            <p className="text-sm" style={{ color: "#64748b", marginTop: "4px" }}>
              {status}
            </p>
          </div>
          <div>
            <Link
              href="/teacher"
              className="rounded-xl text-sm font-bold text-white cursor-pointer transition-colors"
              style={{ background: "linear-gradient(135deg, #8662af, #6b4d91)", padding: "10px 20px" }}
            >
              Retour à Mon atelier
            </Link>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="w-full max-w-screen-2xl mx-auto px-4 py-8">
      <div
        className="rounded-[24px] border border-white/60 shadow-card"
        style={{
          background:
            "radial-gradient(circle at 14% 10%, rgba(255,255,255,0.55), transparent 32%), linear-gradient(150deg, rgba(249,253,255,0.97), rgba(235,245,255,0.97))",
          backdropFilter: "blur(8px)",
          padding: "40px 32px",
          display: "flex",
          flexDirection: "column",
          gap: "24px",
        }}
      >

        {/* Header */}
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide" style={{ color: "#8662af" }}>
            Atelier trombinoscope
          </p>
          <h1 className="font-title text-2xl font-bold" style={{ color: "#1c2857", marginTop: "4px" }}>
            Créer un trombinoscope
          </h1>
          <p className="text-sm" style={{ color: "#64748b", marginTop: "4px" }}>
            Importe les photos en local, glisse-les dans les emplacements, puis ajoute un prénom (et un nom, si tu
            veux) et une phrase sous chaque élève.
          </p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", marginTop: "12px" }}>
            {[
              `Emplacements : ${slots.length}`,
              `Photos importées : ${images.length}`,
              `Photos placées : ${imageUsageCount}`,
              `Prénoms placés : ${firstNameUsageCount}`,
              `Phrases placées : ${sentenceUsageCount}`,
            ].map((chip) => (
              <span
                key={chip}
                className="text-xs font-semibold rounded-xl whitespace-nowrap"
                style={{
                  background: "rgba(134,98,175,0.1)",
                  color: "#6b4d91",
                  padding: "4px 12px",
                }}
              >
                {chip}
              </span>
            ))}
          </div>
          <p className="text-sm" style={{ color: "#64748b", marginTop: "8px" }}>
            {status || "\u00a0"}
          </p>
        </div>

        {/* Two-column layout */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 2fr", gap: "24px", alignItems: "start" }}>
          {/* Left column */}
          <div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
            {/* Section 1: Import photos */}
            <div
              className="rounded-[16px]"
              style={{
                background: "rgba(255,255,255,0.7)",
                border: "1px solid rgba(255,255,255,0.8)",
                boxShadow: "0 2px 12px rgba(29,47,106,0.08)",
                padding: "24px",
                display: "flex",
                flexDirection: "column",
                gap: "16px",
              }}
            >
              <h2 className="text-sm font-bold" style={{ color: "#1c2857" }}>
                1) Importer les photos
              </h2>

              {/* Dropzone */}
              <div
                style={{
                  border: `2px dashed ${isUploadDragOver ? "#8662af" : "rgba(134,98,175,0.3)"}`,
                  borderRadius: "12px",
                  padding: "20px 16px",
                  background: isUploadDragOver ? "rgba(134,98,175,0.06)" : "rgba(255,255,255,0.5)",
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  gap: "8px",
                  transition: "all 0.2s",
                }}
                onDragOver={(event) => {
                  event.preventDefault();
                  event.dataTransfer.dropEffect = "copy";
                  setIsUploadDragOver(true);
                }}
                onDragLeave={() => setIsUploadDragOver(false)}
                onDrop={(event) => {
                  event.preventDefault();
                  setIsUploadDragOver(false);
                  addImageFiles(Array.from(event.dataTransfer.files));
                }}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  style={{ display: "none" }}
                  accept="image/*"
                  multiple
                  onChange={onUploadInputChange}
                />
                <button
                  type="button"
                  className="rounded-xl text-sm font-bold text-white cursor-pointer transition-colors"
                  style={{ background: "linear-gradient(135deg, #8662af, #6b4d91)", padding: "10px 20px" }}
                  onClick={() => fileInputRef.current?.click()}
                >
                  Ajouter des photos
                </button>
                <p className="text-xs" style={{ color: "#64748b", textAlign: "center" }}>
                  Glisse-dépose ici ou clique pour choisir des images.
                </p>
                <p className="text-xs font-semibold" style={{ color: "#dc2626", textAlign: "center" }}>
                  Les photos restent locales et ne sont pas stockées sur le serveur.
                </p>
              </div>

              <button
                type="button"
                className="rounded-xl text-sm font-bold cursor-pointer transition-colors disabled:opacity-60"
                style={{ background: "rgba(239,68,68,0.1)", color: "#dc2626", padding: "10px 20px" }}
                onClick={clearAllLocalImages}
                disabled={images.length === 0}
              >
                Vider toutes les photos
              </button>

              {/* Image bank */}
              <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                {images.length === 0 ? (
                  <p className="text-xs" style={{ color: "#94a3b8" }}>
                    Aucune photo importée.
                  </p>
                ) : (
                  images.map((image) => (
                    <div
                      key={image.id}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "10px",
                        background: "rgba(255,255,255,0.6)",
                        border: "1px solid rgba(134,98,175,0.15)",
                        borderRadius: "10px",
                        padding: "8px 10px",
                      }}
                    >
                      <button
                        type="button"
                        style={{ flexShrink: 0, background: "none", border: "none", padding: 0, cursor: "grab" }}
                        draggable
                        onDragStart={(event) => {
                          event.dataTransfer.effectAllowed = "copyMove";
                          event.dataTransfer.setData(IMAGE_TRANSFER_TYPE, image.id);
                        }}
                        title="Glisse cette photo vers un emplacement"
                      >
                        <Image
                          src={image.objectUrl}
                          alt={image.fileName}
                          width={56}
                          height={44}
                          unoptimized
                          style={{ borderRadius: "6px", objectFit: "cover", display: "block" }}
                        />
                      </button>
                      <div style={{ flex: 1, minWidth: 0, maxWidth: "100%", overflow: "hidden" }}>
                        <p
                          className="text-xs font-semibold"
                          style={{ color: "#1c2857", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
                          title={image.fileName}
                        >
                          {image.fileName.length > 44 ? `${image.fileName.slice(0, 41)}…` : image.fileName}
                        </p>
                        <p className="text-xs" style={{ color: usedImageIds.has(image.id) ? "#8662af" : "#94a3b8" }}>
                          {usedImageIds.has(image.id) ? "Déjà placée" : "Disponible"}
                        </p>
                      </div>
                      <button
                        type="button"
                        className="rounded-xl text-xs font-semibold cursor-pointer transition-colors"
                        style={{ background: "rgba(134,98,175,0.1)", color: "#6b4d91", padding: "6px 12px", flexShrink: 0 }}
                        onClick={() => removeImage(image.id)}
                      >
                        Retirer
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Section 2: Prenom + phrase */}
            <div
              className="rounded-[16px]"
              style={{
                background: "rgba(255,255,255,0.7)",
                border: "1px solid rgba(255,255,255,0.8)",
                boxShadow: "0 2px 12px rgba(29,47,106,0.08)",
                padding: "24px",
                display: "flex",
                flexDirection: "column",
                gap: "16px",
              }}
            >
              <div>
                <h2 className="text-sm font-bold" style={{ color: "#1c2857" }}>
                  2) Prénom, nom et phrase
                </h2>
                <p className="text-xs" style={{ color: "#64748b", marginTop: "4px" }}>
                  Emplacement actif :{" "}
                  <strong style={{ color: "#8662af" }}>No {selectedSlot?.index ?? "-"}</strong>
                </p>
              </div>

              {/* First name field */}
              <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                <label htmlFor="trombi-first-name-input" className="text-xs font-semibold uppercase tracking-wide" style={{ color: "#94a3b8" }}>
                  Prénom
                </label>
                <input
                  id="trombi-first-name-input"
                  className="w-full rounded-xl border border-slate-200 text-sm bg-white focus:outline-none transition-colors"
                  style={{ color: "#1c2857", padding: "10px 16px" }}
                  value={firstNameDraft}
                  onChange={(event) => setFirstNameDraft(event.target.value)}
                  placeholder="Exemple : Jean"
                />
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                <label
                  htmlFor="trombi-last-name-input"
                  className="text-xs font-semibold uppercase tracking-wide"
                  style={{ color: "#94a3b8" }}
                >
                  Nom de famille (facultatif)
                </label>
                <input
                  id="trombi-last-name-input"
                  className="w-full rounded-xl border border-slate-200 text-sm bg-white focus:outline-none transition-colors"
                  style={{ color: "#1c2857", padding: "10px 16px" }}
                  value={lastNameDraft}
                  onChange={(event) => setLastNameDraft(event.target.value)}
                  placeholder="Exemple : Dupont"
                />
              </div>
              <button
                type="button"
                className="rounded-xl text-sm font-bold text-white cursor-pointer transition-colors"
                style={{ background: "linear-gradient(135deg, #8662af, #6b4d91)", padding: "10px 20px" }}
                onClick={applyFirstNameToSelectedSlot}
              >
                Valider le prénom et le nom
              </button>

              {/* Sentence field */}
              <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                <label htmlFor="trombi-sentence-input" className="text-xs font-semibold uppercase tracking-wide" style={{ color: "#94a3b8" }}>
                  Phrase
                </label>
                <textarea
                  id="trombi-sentence-input"
                  className="w-full rounded-xl border border-slate-200 text-sm bg-white focus:outline-none transition-colors"
                  style={{ color: "#1c2857", padding: "10px 16px", resize: "vertical" }}
                  rows={3}
                  value={sentenceDraft}
                  onChange={(event) => setSentenceDraft(event.target.value)}
                  placeholder="Exemple : Jean nage dans la piscine."
                />
              </div>
              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="rounded-xl text-sm font-bold cursor-pointer transition-colors"
                  style={{ background: "#f7c948", color: "#1c2857", padding: "10px 20px" }}
                  onClick={generateSentenceForDraft}
                >
                  Générer aléatoire
                </button>
                <button
                  type="button"
                  className="rounded-xl text-sm font-bold text-white cursor-pointer transition-colors"
                  style={{ background: "linear-gradient(135deg, #8662af, #6b4d91)", padding: "10px 20px" }}
                  onClick={applySentenceToSelectedSlot}
                >
                  Valider la phrase
                </button>
              </div>
              <p className="text-xs" style={{ color: "#94a3b8" }}>
                La phrase est formatée automatiquement : majuscule au début et point final.
              </p>
            </div>
          </div>

          {/* Right column */}
          <div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
            {/* Section 3: Trombinoscope board */}
            <div
              className="rounded-[16px]"
              style={{
                background: "rgba(255,255,255,0.7)",
                border: "1px solid rgba(255,255,255,0.8)",
                boxShadow: "0 2px 12px rgba(29,47,106,0.08)",
                padding: "24px",
                display: "flex",
                flexDirection: "column",
                gap: "16px",
              }}
            >
              <div>
                <h2 className="text-sm font-bold" style={{ color: "#1c2857" }}>
                  3) Planche trombinoscope
                </h2>
                <p className="text-xs" style={{ color: "#64748b", marginTop: "4px" }}>
                  Clique un emplacement pour l&apos;activer, glisse une photo depuis la colonne de gauche, puis ajoute
                  un prénom et une phrase. Tu peux aussi glisser une phrase d&apos;un emplacement vers un autre pour la
                  déplacer.
                </p>
              </div>

              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="rounded-xl text-sm font-bold cursor-pointer transition-colors"
                  style={{ background: "#f7c948", color: "#1c2857", padding: "10px 20px" }}
                  onClick={addSlot}
                >
                  + Ajouter un emplacement
                </button>
                <button
                  type="button"
                  className="rounded-xl text-sm font-bold text-white cursor-pointer transition-colors disabled:opacity-60"
                  style={{ background: "linear-gradient(135deg, #8662af, #6b4d91)", padding: "10px 20px" }}
                  onClick={removeLastSlot}
                  disabled={slots.length <= BASE_SLOT_COUNT}
                >
                  Retirer le dernier
                </button>
              </div>
              <p className="text-xs" style={{ color: "#94a3b8" }}>
                Tu peux dépasser 8 emplacements selon la taille de la classe.
              </p>

              {/* Slot grid */}
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fill, minmax(160px, 1fr))",
                  gap: "12px",
                }}
              >
                {slots.map((slot) => {
                  const image = slot.imageId ? imageById.get(slot.imageId) ?? null : null;
                  const isSelected = selectedSlot?.id === slot.id;

                  return (
                    <div
                      key={slot.id}
                      className="rounded-[16px] text-center cursor-pointer"
                      style={{
                        background: isSelected ? "rgba(134,98,175,0.12)" : "rgba(255,255,255,0.7)",
                        border: isSelected ? "2px solid #8662af" : "1px solid rgba(255,255,255,0.8)",
                        boxShadow: isSelected
                          ? "0 2px 12px rgba(134,98,175,0.18)"
                          : "0 2px 8px rgba(29,47,106,0.07)",
                        padding: "12px 10px",
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        gap: "8px",
                        transition: "all 0.15s",
                      }}
                      onClick={() => setSelectedSlotId(slot.id)}
                    >
                      {/* Slot header */}
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%" }}>
                        <span className="text-xs font-bold" style={{ color: isSelected ? "#6b4d91" : "#1c2857" }}>
                          No {slot.index}
                        </span>
                        {slot.imageId ? (
                          <button
                            type="button"
                            className="text-xs font-bold cursor-pointer transition-colors"
                            style={{
                              background: "rgba(239,68,68,0.1)",
                              color: "#dc2626",
                              border: "none",
                              borderRadius: "6px",
                              padding: "2px 6px",
                            }}
                            onClick={(event) => {
                              event.stopPropagation();
                              clearSlotImage(slot.id);
                            }}
                            title="Retirer la photo de cet emplacement"
                          >
                            ×
                          </button>
                        ) : null}
                      </div>

                      {/* Image drop zone */}
                      <div
                        style={{
                          width: "100%",
                          aspectRatio: "4/3",
                          borderRadius: "10px",
                          background:
                            dragOverImageSlotId === slot.id
                              ? "rgba(134,98,175,0.15)"
                              : "rgba(134,98,175,0.05)",
                          border: `2px dashed ${dragOverImageSlotId === slot.id ? "#8662af" : "rgba(134,98,175,0.25)"}`,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          overflow: "hidden",
                          transition: "all 0.15s",
                        }}
                        onDragOver={(event) => {
                          event.preventDefault();
                          event.dataTransfer.dropEffect = "copy";
                          setDragOverImageSlotId(slot.id);
                        }}
                        onDragLeave={() =>
                          setDragOverImageSlotId((currentSlotId) =>
                            currentSlotId === slot.id ? null : currentSlotId,
                          )
                        }
                        onDrop={(event) => {
                          event.preventDefault();
                          const imageId = event.dataTransfer.getData(IMAGE_TRANSFER_TYPE);
                          setDragOverImageSlotId(null);
                          if (!imageId) return;
                          assignImageToSlot(slot.id, imageId);
                        }}
                      >
                        {image ? (
                          <Image
                            src={image.objectUrl}
                            alt={image.fileName}
                            width={160}
                            height={120}
                            unoptimized
                            style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                          />
                        ) : (
                          <span className="text-xs" style={{ color: "#94a3b8" }}>
                            Glisse une photo ici
                          </span>
                        )}
                      </div>

                      {/* First name + optional last name */}
                      <div
                        style={{
                          width: "100%",
                          background: "rgba(247,201,72,0.15)",
                          border: "1px solid rgba(247,201,72,0.4)",
                          borderRadius: "8px",
                          padding: "4px 8px",
                          minHeight: "24px",
                          display: "flex",
                          flexDirection: "column",
                          alignItems: "center",
                          justifyContent: "center",
                          gap: "1px",
                        }}
                      >
                        {slot.firstName ? (
                          <span className="text-xs font-bold" style={{ color: "#1c2857" }}>
                            {slot.firstName}
                          </span>
                        ) : (
                          <span className="text-xs" style={{ color: "#94a3b8" }}>
                            Prénom non défini
                          </span>
                        )}
                        {slot.lastName ? (
                          <span className="text-xs" style={{ color: "#1c2857" }}>
                            {slot.lastName}
                          </span>
                        ) : null}
                      </div>

                      {/* Sentence drop zone */}
                      <div
                        style={{
                          width: "100%",
                          background:
                            dragOverSentenceSlotId === slot.id
                              ? "rgba(134,98,175,0.1)"
                              : "rgba(255,255,255,0.5)",
                          border: `1px dashed ${dragOverSentenceSlotId === slot.id ? "#8662af" : "rgba(134,98,175,0.2)"}`,
                          borderRadius: "8px",
                          padding: "6px 8px",
                          minHeight: "32px",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          transition: "all 0.15s",
                        }}
                        onDragOver={(event) => {
                          event.preventDefault();
                          event.dataTransfer.dropEffect = "move";
                          setDragOverSentenceSlotId(slot.id);
                        }}
                        onDragLeave={() =>
                          setDragOverSentenceSlotId((currentSlotId) =>
                            currentSlotId === slot.id ? null : currentSlotId,
                          )
                        }
                        onDrop={(event) => {
                          event.preventDefault();
                          const sourceSlotId = event.dataTransfer.getData(SENTENCE_TRANSFER_TYPE);
                          setDragOverSentenceSlotId(null);
                          if (!sourceSlotId) return;
                          moveSentenceBetweenSlots(sourceSlotId, slot.id);
                        }}
                      >
                        {slot.sentence ? (
                          <button
                            type="button"
                            className="text-xs cursor-pointer"
                            style={{
                              background: "none",
                              border: "none",
                              color: "#1c2857",
                              textAlign: "center",
                              cursor: "grab",
                              padding: 0,
                            }}
                            draggable
                            onDragStart={(event) => {
                              event.dataTransfer.effectAllowed = "move";
                              event.dataTransfer.setData(SENTENCE_TRANSFER_TYPE, slot.id);
                            }}
                            title="Glisse la phrase vers un autre emplacement"
                          >
                            {slot.sentence}
                          </button>
                        ) : (
                          <span className="text-xs" style={{ color: "#94a3b8" }}>
                            Phrase non définie
                          </span>
                        )}
                      </div>

                      {/* Clear buttons */}
                      {slot.firstName || slot.lastName || slot.sentence ? (
                        <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", justifyContent: "center" }}>
                          {slot.firstName ? (
                            <button
                              type="button"
                              className="rounded-xl text-xs font-semibold cursor-pointer transition-colors"
                              style={{ background: "rgba(134,98,175,0.1)", color: "#6b4d91", padding: "4px 10px" }}
                              onClick={(event) => {
                                event.stopPropagation();
                                clearSlotFirstName(slot.id);
                              }}
                            >
                              Vider prénom
                            </button>
                          ) : null}
                          {slot.lastName ? (
                            <button
                              type="button"
                              className="rounded-xl text-xs font-semibold cursor-pointer transition-colors"
                              style={{ background: "rgba(134,98,175,0.1)", color: "#6b4d91", padding: "4px 10px" }}
                              onClick={(event) => {
                                event.stopPropagation();
                                clearSlotLastName(slot.id);
                              }}
                            >
                              Vider le nom
                            </button>
                          ) : null}
                          {slot.sentence ? (
                            <button
                              type="button"
                              className="rounded-xl text-xs font-semibold cursor-pointer transition-colors"
                              style={{ background: "rgba(134,98,175,0.1)", color: "#6b4d91", padding: "4px 10px" }}
                              onClick={(event) => {
                                event.stopPropagation();
                                clearSlotSentence(slot.id);
                              }}
                            >
                              Vider phrase
                            </button>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Section 4: PDF export */}
            <div
              className="rounded-[16px]"
              style={{
                background: "rgba(255,255,255,0.7)",
                border: "1px solid rgba(255,255,255,0.8)",
                boxShadow: "0 2px 12px rgba(29,47,106,0.08)",
                padding: "24px",
                display: "flex",
                flexDirection: "column",
                gap: "16px",
              }}
            >
              <div>
                <h2 className="text-sm font-bold" style={{ color: "#1c2857" }}>
                  4) Export PDF
                </h2>
                <p className="text-xs" style={{ color: "#64748b", marginTop: "4px" }}>
                  Génère un aperçu PDF en direct puis télécharge la version finale.
                </p>
              </div>

              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="rounded-xl text-sm font-bold text-white cursor-pointer transition-colors disabled:cursor-not-allowed disabled:opacity-60"
                  style={{ background: "linear-gradient(135deg, #8662af, #6b4d91)", padding: "10px 20px" }}
                  onClick={() => void refreshPdfPreview()}
                  disabled={isRefreshingPdfPreview || !hasTrombiExport}
                  title={
                    hasTrombiExport
                      ? "Met à jour l'aperçu avec les emplacements remplis"
                      : "Ajoute une photo, un prénom ou une phrase sur au moins un emplacement."
                  }
                >
                  {isRefreshingPdfPreview ? "Actualisation..." : "Actualiser l'aperçu PDF"}
                </button>
                <button
                  type="button"
                  className="rounded-xl text-sm font-bold cursor-pointer transition-colors disabled:cursor-not-allowed disabled:opacity-60"
                  style={{ background: "#f7c948", color: "#1c2857", padding: "10px 20px" }}
                  onClick={() => void downloadPdf()}
                  disabled={isDownloadingPdf || !hasTrombiExport}
                  title={
                    hasTrombiExport
                      ? "Télécharge le trombinoscope des emplacements remplis"
                      : "Ajoute une photo, un prénom ou une phrase sur au moins un emplacement."
                  }
                >
                  {isDownloadingPdf ? "Génération..." : "Télécharger le PDF"}
                </button>
                <button
                  type="button"
                  className="rounded-xl text-sm font-bold cursor-pointer transition-colors disabled:cursor-not-allowed disabled:opacity-60"
                  style={{ background: "rgba(99,198,168,0.16)", color: "#2d9c7a", padding: "10px 20px" }}
                  onClick={() => void downloadPorteManteau()}
                  disabled={isDownloadingPorteManteau || !hasPorteManteauExport}
                  title={
                    hasPorteManteauExport
                      ? "Une grande carte par élève (prénom, nom facultatif et photo) pour le porte-manteau"
                      : "Ajoute au moins un prénom pour générer les étiquettes."
                  }
                >
                  {isDownloadingPorteManteau ? "Génération..." : "🏷️ Étiquettes porte-manteau"}
                </button>
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                <p className="text-xs font-semibold uppercase tracking-wide" style={{ color: "#94a3b8" }}>
                  Aperçu PDF en direct
                </p>
                {pdfPreviewUrl ? (
                  <iframe
                    title="Aperçu PDF du trombinoscope"
                    src={pdfPreviewUrl}
                    style={{ width: "100%", height: "480px", borderRadius: "12px", border: "1px solid rgba(134,98,175,0.2)" }}
                  />
                ) : (
                  <p className="text-xs" style={{ color: "#94a3b8" }}>
                    Clique sur <strong style={{ color: "#6b4d91" }}>Actualiser l&apos;aperçu PDF</strong> pour afficher
                    la simulation.
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
