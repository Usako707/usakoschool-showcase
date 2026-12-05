"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { PackAtelier, type ItemImageUploadState } from "@/components/teacher/pack-atelier";
import { PackCollection } from "@/components/teacher/pack-collection";
import { canAccessTeacherArea } from "@/lib/access-policy";
import { notifyTeacherStorageChanged } from "@/lib/teacher-storage-events";

type AuthUser = {
  id: string;
  email: string;
  role: "teacher" | "parent" | "admin";
};

type PackStatus = "draft" | "review" | "published" | "archived";
type ResourceLevel = "Maternelle" | "CP" | "CE1" | "CE2" | "Mixte";
type ResourceTheme = "Fantasy" | "General";

type PackListItem = {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  level: ResourceLevel;
  subject: string;
  theme: ResourceTheme;
  status: PackStatus;
  isReadyMade: boolean;
  forkedFrom?: { id: string; title: string } | null;
  createdAt: string;
  updatedAt: string;
  itemCount: number;
  coverPreviews?: string[];
  createdBy: string;
  author: {
    id: string;
    email: string;
    firstName: string | null;
    lastName: string | null;
  };
};

type PackItem = {
  id: string;
  label: string;
  phonetic: string | null;
  hint: string | null;
  sortOrder: number;
  assetCount: number;
  selectedAssetId: string | null;
  selectedImageUrl: string | null;
  selectedImageSource: "upload" | "ai" | null;
  catalogOriginalUrl: string | null;
  assets: Array<{
    id: string;
    imageUrl: string;
    source: "upload" | "ai";
    status: "draft" | "approved" | "rejected";
    createdAt: string;
  }>;
};

type PackDetail = PackListItem & {
  items: PackItem[];
};

type ItemDraft = {
  label: string;
  phonetic: string;
  hint: string;
  sortOrder: number;
};

type ItemImageToast = {
  key: number;
  itemId: string;
  tone: "success" | "warning";
  message: string;
};

type PackConfirmModal =
  | {
      kind: "delete-pack";
      packId: string;
      packTitle: string;
    }
  | {
      kind: "delete-item";
      packId: string;
      itemId: string;
      itemLabel: string;
      catalogueTitle: string | null;
    }
  | {
      kind: "delete-item-image";
      packId: string;
      itemId: string;
      assetId: string;
      itemLabel: string;
      catalogueTitle: string | null;
    };

type ForkNotice = {
  packId: string;
  title: string;
  sourcePackId: string;
  sourceTitle: string;
};

function forkMessage(fork: ForkNotice) {
  return `Ta version « ${fork.title} » est dans Mes packs. Le préfait « ${fork.sourceTitle} » reste inchangé.`;
}

function confirmCopy(modal: PackConfirmModal) {
  if (modal.kind === "delete-pack") {
    return {
      title: "Supprimer ce pack ?",
      body: `Le pack "${modal.packTitle}" sera supprimé définitivement.`,
      detail: "Cette action est irréversible.",
    };
  }

  if (modal.kind === "delete-item" && modal.catalogueTitle) {
    return {
      title: "Retirer ce mot de ta version ?",
      body: `Le mot « ${modal.itemLabel} » sera retiré de ta version. Le préfait « ${modal.catalogueTitle} » reste inchangé.`,
      detail: "Tu continues ensuite sur ta version, dans Mes packs.",
    };
  }

  if (modal.kind === "delete-item") {
    return {
      title: "Supprimer cet item ?",
      body: `L’item "${modal.itemLabel}" sera supprimé du pack.`,
      detail: "L’item disparaîtra de la liste et ne sera plus dans le PDF.",
    };
  }

  if (modal.catalogueTitle) {
    return {
      title: "Retirer cette image de ta version ?",
      body: `L'image de « ${modal.itemLabel} » sera retirée de ta version. Le préfait « ${modal.catalogueTitle} » reste inchangé.`,
      detail: "Tu continues ensuite sur ta version, dans Mes packs.",
    };
  }

  return {
    title: "Supprimer cette image ?",
    body: `L’image sélectionnée pour "${modal.itemLabel}" sera retirée de l’item.`,
    detail: "Le fichier sera aussi supprimé du serveur s’il n’est pas utilisé ailleurs.",
  };
}

const levelOptions: ResourceLevel[] = ["Maternelle", "CP", "CE1", "CE2", "Mixte"];
// Fantasy reste en base. Il n'est plus proposable à la création.
const themeOptions: ResourceTheme[] = ["General"];
const statusOptions: PackStatus[] = ["draft", "review", "published", "archived"];

function statusLabel(status: PackStatus) {
  if (status === "draft") {
    return "Brouillon";
  }

  if (status === "review") {
    return "Relecture";
  }

  if (status === "published") {
    return "Publié";
  }

  return "Archivé";
}

function authorLabel(author: PackListItem["author"]) {
  const full = [author.firstName, author.lastName].filter(Boolean).join(" ").trim();
  return full || author.email;
}

function formatShortDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return new Intl.DateTimeFormat("fr-FR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
}

export default function TeacherPacksPage() {
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [status, setStatus] = useState("Chargement...");
  const [packs, setPacks] = useState<PackListItem[]>([]);
  const [isLoadingPacks, setIsLoadingPacks] = useState(false);
  const [selectedPackId, setSelectedPackId] = useState("");
  const [selectedPack, setSelectedPack] = useState<PackDetail | null>(null);
  const [isLoadingPackDetail, setIsLoadingPackDetail] = useState(false);

  const [subjects, setSubjects] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"" | PackStatus>("");
  const [subjectFilter, setSubjectFilter] = useState("");
  const [mineOnly, setMineOnly] = useState(false);

  // Deux vues : "collection" (liste + creation) quand aucun pack n'est
  // selectionne, "atelier" (items, images, PDF) quand un pack est ouvert.
  const [isCreateFormOpen, setIsCreateFormOpen] = useState(false);
  const [isPackSettingsOpen, setIsPackSettingsOpen] = useState(false);
  const [expandedItemId, setExpandedItemId] = useState<string | null>(null);
  const [isAddMotOpen, setIsAddMotOpen] = useState(false);

  const [isCreatingPack, setIsCreatingPack] = useState(false);
  const [isSavingPack, setIsSavingPack] = useState(false);
  const [isDeletingPack, setIsDeletingPack] = useState(false);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);
  // Parties du PDF cochees par la maitresse (composition a la carte).
  const [pdfParts, setPdfParts] = useState({
    cards: true,
    memory: true,
    loto: true,
    familles: true,
    relier: true,
  });
  const [isRefreshingPdfPreview, setIsRefreshingPdfPreview] = useState(false);
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState<string | null>(null);

  const [createForm, setCreateForm] = useState({
    title: "",
    description: "",
    level: "Maternelle" as ResourceLevel,
    subject: "",
    theme: "General" as ResourceTheme,
    status: "draft" as PackStatus,
  });

  const [editForm, setEditForm] = useState({
    title: "",
    description: "",
    level: "Maternelle" as ResourceLevel,
    subject: "",
    theme: "General" as ResourceTheme,
    status: "draft" as PackStatus,
  });

  const [newItemForm, setNewItemForm] = useState({
    label: "",
    phonetic: "",
    hint: "",
  });
  const [isAddingItem, setIsAddingItem] = useState(false);
  const [itemDrafts, setItemDrafts] = useState<Record<string, ItemDraft>>({});
  const [savingItemId, setSavingItemId] = useState<string | null>(null);
  const [deletingItemId, setDeletingItemId] = useState<string | null>(null);
  const [itemImageUpload, setItemImageUpload] = useState<ItemImageUploadState | null>(null);
  const [deletingItemImageId, setDeletingItemImageId] = useState<string | null>(null);
  const [attachingGalleryItemId, setAttachingGalleryItemId] = useState<string | null>(null);
  const [restoringItemImageId, setRestoringItemImageId] = useState<string | null>(null);
  const [itemImageToast, setItemImageToast] = useState<ItemImageToast | null>(null);
  const [forkBanner, setForkBanner] = useState<string | null>(null);
  const [confirmModal, setConfirmModal] = useState<PackConfirmModal | null>(null);
  const [dragOverItemId, setDragOverItemId] = useState<string | null>(null);

  const canManage = useMemo(() => (user ? canAccessTeacherArea(user.role) : false), [user]);

  const readyMadePacks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return packs.filter((pack) => {
      if (!pack.isReadyMade) return false;
      if (!q) return true;
      return (
        pack.title.toLowerCase().includes(q) ||
        (pack.description ?? "").toLowerCase().includes(q) ||
        pack.subject.toLowerCase().includes(q)
      );
    });
  }, [packs, search]);
  const personalPacks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return packs.filter((pack) => {
      if (pack.isReadyMade) return false;
      if (!q) return true;
      return (
        pack.title.toLowerCase().includes(q) ||
        (pack.description ?? "").toLowerCase().includes(q) ||
        pack.subject.toLowerCase().includes(q)
      );
    });
  }, [packs, search]);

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

        fetch("/api/teacher/subjects")
          .then((r) => r.json())
          .then((d: { subjects?: { id: number; name: string }[] }) => {
            const names = (d.subjects ?? []).map((s) => s.name);
            setSubjects(names);
            if (names.length > 0) {
              setCreateForm((previous) => ({ ...previous, subject: names[0] }));
            }
          })
          .catch(() => undefined);
      } catch {
        setStatus("Impossible de vérifier la session.");
      }
    }

    void loadContext();
  }, [router]);

  async function fetchPacks(keepPackId?: string) {
    setIsLoadingPacks(true);
    try {
      const params = new URLSearchParams();

      if (search.trim()) {
        params.set("q", search.trim());
      }

      if (statusFilter) {
        params.set("status", statusFilter);
      }

      if (subjectFilter) {
        params.set("subject", subjectFilter);
      }

      params.set("mine", mineOnly ? "1" : "0");
      params.set("limit", "80");

      const response = await fetch(`/api/teacher/packs?${params.toString()}`);
      const payload = (await response.json()) as {
        packs?: PackListItem[];
        error?: string;
      };

      if (!response.ok) {
        setStatus(payload.error ?? "Impossible de charger les packs.");
        setPacks([]);
        return false;
      }

      const nextPacks = payload.packs ?? [];
      setPacks(nextPacks);
      if (keepPackId) {
        return true;
      }

      setStatus(nextPacks.length === 0 ? "Aucun pack pour ces filtres." : "");

      if (nextPacks.length === 0) {
        setSelectedPackId("");
        setSelectedPack(null);
        return true;
      }

      // Keep collection visible by default; only clear if the open pack vanished.
      if (selectedPackId && !nextPacks.some((pack) => pack.id === selectedPackId)) {
        setSelectedPackId("");
        setSelectedPack(null);
      }

      return true;
    } catch {
      setStatus("Erreur réseau pendant le chargement des packs.");
      setPacks([]);
      return false;
    } finally {
      setIsLoadingPacks(false);
    }
  }

  async function loadPackDetail(packId: string) {
    if (!packId) {
      setSelectedPack(null);
      return;
    }

    setIsLoadingPackDetail(true);
    try {
      const response = await fetch(`/api/teacher/packs/${packId}`);
      const payload = (await response.json()) as {
        pack?: PackDetail;
        error?: string;
      };

      if (!response.ok || !payload.pack) {
        setStatus(payload.error ?? "Impossible de charger le pack.");
        setSelectedPack(null);
        return;
      }

      const pack = payload.pack;
      setSelectedPack(pack);
      setEditForm({
        title: pack.title,
        description: pack.description ?? "",
        level: pack.level,
        subject: pack.subject,
        theme: pack.theme,
        status: pack.status,
      });
      setItemDrafts(
        Object.fromEntries(
          pack.items.map((item) => [
            item.id,
            {
              label: item.label,
              phonetic: item.phonetic ?? "",
              hint: item.hint ?? "",
              sortOrder: item.sortOrder,
            },
          ]),
        ),
      );
    } catch {
      setStatus("Erreur réseau pendant le chargement du pack.");
      setSelectedPack(null);
    } finally {
      setIsLoadingPackDetail(false);
    }
  }

  useEffect(() => {
    if (!canManage) {
      return;
    }

    void fetchPacks();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canManage]);

  useEffect(() => {
    if (!selectedPackId) {
      setSelectedPack(null);
      return;
    }

    void loadPackDetail(selectedPackId);
  }, [selectedPackId]);

  useEffect(() => {
    setExpandedItemId(null);
    setIsAddMotOpen(false);
    setIsPackSettingsOpen(false);
  }, [selectedPackId]);

  useEffect(() => {
    return () => {
      if (pdfPreviewUrl) {
        window.URL.revokeObjectURL(pdfPreviewUrl);
      }
    };
  }, [pdfPreviewUrl]);

  useEffect(() => {
    setPdfPreviewUrl((previous) => {
      if (previous) {
        window.URL.revokeObjectURL(previous);
      }
      return null;
    });
    setItemImageToast(null);
    setConfirmModal(null);
  }, [selectedPackId]);

  useEffect(() => {
    if (!itemImageToast) {
      return;
    }

    const timeoutId = window.setTimeout(() => {
      setItemImageToast((current) => (current?.key === itemImageToast.key ? null : current));
    }, 2800);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [itemImageToast]);

  useEffect(() => {
    if (!confirmModal) {
      return;
    }

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setConfirmModal(null);
      }
    };

    window.addEventListener("keydown", handleEscape);

    return () => {
      window.removeEventListener("keydown", handleEscape);
    };
  }, [confirmModal]);

  function showItemImageToast(
    itemId: string,
    message: string,
    tone: "success" | "warning" = "success",
  ) {
    setItemImageToast({
      key: Date.now(),
      itemId,
      tone,
      message,
    });
  }

  async function landOnFork(fork: ForkNotice | null | undefined) {
    if (!fork?.packId) {
      return false;
    }

    setForkBanner(forkMessage(fork));
    setStatus("");
    setSelectedPack(null);
    setSelectedPackId(fork.packId);
    await fetchPacks(fork.packId);
    return true;
  }

  function handleCloseAtelier() {
    setForkBanner(null);
    setSelectedPackId("");
    setSelectedPack(null);
    setIsPackSettingsOpen(false);
    if (pdfPreviewUrl) {
      URL.revokeObjectURL(pdfPreviewUrl);
      setPdfPreviewUrl(null);
    }
    void fetchPacks().then((loaded) => {
      if (loaded) {
        setStatus("Retour à la collection de packs.");
      }
    });
  }

  async function handleCreatePack() {
    if (!createForm.title.trim()) {
      setStatus("Le titre du pack est obligatoire.");
      return;
    }

    setIsCreatingPack(true);
    setStatus("Création du pack...");

    try {
      const response = await fetch("/api/teacher/packs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: createForm.title.trim(),
          description: createForm.description.trim() || null,
          level: createForm.level,
          subject: createForm.subject,
          theme: createForm.theme,
          status: createForm.status,
        }),
      });

      const payload = (await response.json()) as {
        pack?: PackListItem;
        error?: string;
      };

      if (!response.ok || !payload.pack) {
        setStatus(payload.error ?? "Impossible de créer le pack.");
        return;
      }

      setCreateForm({
        title: "",
        description: "",
        level: createForm.level,
        subject: createForm.subject,
        theme: createForm.theme,
        status: "draft",
      });

      await fetchPacks();
      setIsCreateFormOpen(false);
      setSelectedPackId(payload.pack.id);
      setStatus(`Pack créé : ${payload.pack.title}. Ajoute maintenant ses items.`);
    } catch {
      setStatus("Erreur réseau pendant la création du pack.");
    } finally {
      setIsCreatingPack(false);
    }
  }

  async function handleSavePack() {
    if (!selectedPack) {
      setStatus("Sélectionne un pack.");
      return;
    }

    if (!editForm.title.trim()) {
      setStatus("Le titre du pack est obligatoire.");
      return;
    }

    setIsSavingPack(true);
    setStatus("Enregistrement du pack...");

    try {
      const response = await fetch(`/api/teacher/packs/${selectedPack.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: editForm.title.trim(),
          description: editForm.description.trim() || null,
          level: editForm.level,
          subject: editForm.subject,
          theme: editForm.theme,
          status: editForm.status,
        }),
      });

      const payload = (await response.json()) as {
        pack?: PackDetail;
        fork?: ForkNotice | null;
        error?: string;
      };

      if (!response.ok || !payload.pack) {
        setStatus(payload.error ?? "Impossible de modifier le pack.");
        return;
      }

      if (await landOnFork(payload.fork)) {
        return;
      }

      setForkBanner(null);
      setSelectedPack(payload.pack);
      await fetchPacks();
      setStatus(`Pack mis à jour : ${payload.pack.title}.`);
    } catch {
      setStatus("Erreur réseau pendant la mise à jour du pack.");
    } finally {
      setIsSavingPack(false);
    }
  }

  function handleDeletePack() {
    if (!selectedPack) {
      return;
    }

    setConfirmModal({
      kind: "delete-pack",
      packId: selectedPack.id,
      packTitle: selectedPack.title,
    });
  }

  async function runDeletePack(packId: string, packTitle: string) {
    setIsDeletingPack(true);
    setStatus("Suppression du pack...");

    try {
      const response = await fetch(`/api/teacher/packs/${packId}`, {
        method: "DELETE",
      });

      const payload = (await response.json()) as {
        deleted?: boolean;
        title?: string;
        error?: string;
      };

      if (!response.ok || !payload.deleted) {
        setStatus(payload.error ?? "Impossible de supprimer le pack.");
        return;
      }

      setSelectedPackId("");
      setSelectedPack(null);
      await fetchPacks();
      setStatus(`Pack supprimé : ${payload.title ?? packTitle}.`);
    } catch {
      setStatus("Erreur réseau pendant la suppression.");
    } finally {
      setIsDeletingPack(false);
    }
  }

  function selectedPdfParts() {
    return (["cards", "memory", "loto", "familles", "relier"] as const).filter(
      (part) => pdfParts[part],
    );
  }

  async function fetchPrintablePdfBlob(packId: string, packSlug: string) {
    const parts = selectedPdfParts();
    const response = await fetch(`/api/teacher/packs/${packId}/printable?parts=${parts.join(",")}`);

    if (!response.ok) {
      const payload = (await response.json().catch(() => null)) as { error?: string } | null;
      setStatus(payload?.error ?? "Impossible de générer le PDF.");
      return null;
    }

    const blob = await response.blob();
    const contentDisposition = response.headers.get("Content-Disposition") ?? "";
    const filenameMatch = /filename\*?=(?:UTF-8'')?"?([^\";]+)"?/i.exec(contentDisposition);
    const fileName = filenameMatch?.[1]
      ? decodeURIComponent(filenameMatch[1].trim())
      : `pack_${packSlug}_${parts.join("-") || "pdf"}.pdf`;

    return { blob, fileName };
  }

  async function handleDownloadPrintableKit() {
    if (!selectedPack) {
      setStatus("Sélectionne un pack avant génération PDF.");
      return;
    }

    if (selectedPdfParts().length === 0) {
      setStatus("Coche au moins une partie à inclure.");
      return;
    }

    setIsDownloadingPdf(true);
    setStatus("Génération du PDF...");

    try {
      const payload = await fetchPrintablePdfBlob(selectedPack.id, selectedPack.slug);
      if (!payload) {
        return;
      }

      const blobUrl = window.URL.createObjectURL(payload.blob);

      const link = document.createElement("a");
      link.href = blobUrl;
      link.download = payload.fileName;
      document.body.append(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(blobUrl);

      setStatus(`PDF généré : ${payload.fileName}`);
    } catch {
      setStatus("Erreur réseau pendant la génération du PDF.");
    } finally {
      setIsDownloadingPdf(false);
    }
  }

  async function handleRefreshPdfPreview() {
    if (!selectedPack) {
      setStatus("Sélectionne un pack avant l'aperçu PDF.");
      return;
    }

    if (selectedPdfParts().length === 0) {
      setStatus("Coche au moins une partie à prévisualiser.");
      return;
    }

    setIsRefreshingPdfPreview(true);
    setStatus("Actualisation de l'aperçu PDF...");

    try {
      const payload = await fetchPrintablePdfBlob(selectedPack.id, selectedPack.slug);
      if (!payload) {
        return;
      }

      const nextPreviewUrl = window.URL.createObjectURL(payload.blob);
      setPdfPreviewUrl((previous) => {
        if (previous) {
          window.URL.revokeObjectURL(previous);
        }
        return nextPreviewUrl;
      });

      setStatus(`Aperçu PDF mis à jour : ${payload.fileName}`);
    } catch {
      setStatus("Erreur réseau pendant l'aperçu PDF.");
    } finally {
      setIsRefreshingPdfPreview(false);
    }
  }

  async function handleAddItem() {
    if (!selectedPack) {
      setStatus("Sélectionne un pack avant d'ajouter un item.");
      return;
    }

    if (!newItemForm.label.trim()) {
      setStatus("Le label de l'item est obligatoire.");
      return;
    }

    setIsAddingItem(true);
    setStatus("Ajout de l'item...");

    try {
      const response = await fetch(`/api/teacher/packs/${selectedPack.id}/items`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          label: newItemForm.label.trim(),
          phonetic: newItemForm.phonetic.trim() || null,
          hint: newItemForm.hint.trim() || null,
        }),
      });

      const payload = (await response.json()) as {
        item?: PackItem;
        fork?: ForkNotice | null;
        error?: string;
      };

      if (!response.ok || !payload.item) {
        setStatus(payload.error ?? "Impossible d'ajouter l'item.");
        return;
      }

      if (await landOnFork(payload.fork)) {
        setNewItemForm({ label: "", phonetic: "", hint: "" });
        setIsAddMotOpen(false);
        return;
      }

      setForkBanner(null);
      setNewItemForm({ label: "", phonetic: "", hint: "" });
      await loadPackDetail(selectedPack.id);
      setIsAddMotOpen(false);
      setExpandedItemId(payload.item.id);
      await fetchPacks();
      setStatus(`Item ajouté : ${payload.item.label}.`);
    } catch {
      setStatus("Erreur réseau pendant l'ajout de l'item.");
    } finally {
      setIsAddingItem(false);
    }
  }

  async function handleSaveItem(itemId: string) {
    if (!selectedPack) {
      return;
    }

    const draft = itemDrafts[itemId];
    if (!draft || !draft.label.trim()) {
      setStatus("Le label d'un item ne peut pas être vide.");
      return;
    }

    setSavingItemId(itemId);
    setStatus("Enregistrement item...");

    try {
      const response = await fetch(`/api/teacher/packs/${selectedPack.id}/items/${itemId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          label: draft.label.trim(),
          phonetic: draft.phonetic.trim() || null,
          hint: draft.hint.trim() || null,
          sortOrder: draft.sortOrder,
        }),
      });

      const payload = (await response.json()) as {
        item?: PackItem;
        fork?: ForkNotice | null;
        error?: string;
      };

      if (!response.ok || !payload.item) {
        setStatus(payload.error ?? "Impossible de modifier l'item.");
        return;
      }

      if (await landOnFork(payload.fork)) {
        return;
      }

      setForkBanner(null);
      await loadPackDetail(selectedPack.id);
      setStatus(`Item mis à jour : ${payload.item.label}.`);
    } catch {
      setStatus("Erreur réseau pendant la mise à jour de l'item.");
    } finally {
      setSavingItemId(null);
    }
  }

  function handleDeleteItem(itemId: string) {
    if (!selectedPack) {
      return;
    }

    const itemLabel = selectedPack.items.find((item) => item.id === itemId)?.label ?? "cet item";
    setConfirmModal({
      kind: "delete-item",
      packId: selectedPack.id,
      itemId,
      itemLabel,
      catalogueTitle: selectedPack.isReadyMade ? selectedPack.title : null,
    });
  }

  async function runDeleteItem(packId: string, itemId: string, itemLabel: string) {
    setDeletingItemId(itemId);
    setStatus("Suppression item...");

    try {
      const response = await fetch(`/api/teacher/packs/${packId}/items/${itemId}`, {
        method: "DELETE",
      });

      const payload = (await response.json()) as {
        deleted?: boolean;
        label?: string;
        fork?: ForkNotice | null;
        error?: string;
      };

      if (!response.ok || !payload.deleted) {
        setStatus(payload.error ?? "Impossible de supprimer l'item.");
        return;
      }

      if (await landOnFork(payload.fork)) {
        return;
      }

      setForkBanner(null);
      await loadPackDetail(packId);
      await fetchPacks();
      setStatus(`Item supprimé : ${payload.label ?? itemLabel}.`);
    } catch {
      setStatus("Erreur réseau pendant la suppression de l'item.");
    } finally {
      setDeletingItemId(null);
    }
  }

  function uploadImageFile(file: File, itemId: string) {
    return new Promise<string | null>((resolve) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", "/api/teacher/resources/upload");
      xhr.upload.onprogress = (event) => {
        if (!event.lengthComputable || event.total <= 0) return;
        const percent = Math.min(100, Math.round((event.loaded / event.total) * 100));
        setItemImageUpload({ itemId, phase: "upload", percent });
      };
      xhr.upload.onload = () => {
        setItemImageUpload({ itemId, phase: "processing", percent: 100 });
        setStatus("Traitement de l'image...");
      };
      xhr.onerror = () => {
        setStatus("Erreur réseau pendant l'ajout de l'image.");
        resolve(null);
      };
      xhr.onload = () => {
        let payload: {
          fileUrl?: string;
          fileType?: "pdf" | "image";
          error?: string;
        } = {};
        try {
          payload = JSON.parse(xhr.responseText) as typeof payload;
        } catch {
          payload = {};
        }
        if (xhr.status < 200 || xhr.status >= 300 || !payload.fileUrl) {
          setStatus(payload.error ?? "Upload image impossible.");
          resolve(null);
          return;
        }
        notifyTeacherStorageChanged();
        if (payload.fileType !== "image") {
          setStatus("Le fichier chargé n'est pas une image.");
          resolve(null);
          return;
        }
        resolve(payload.fileUrl);
      };
      const formData = new FormData();
      formData.append("file", file);
      formData.append("imageUse", "lexicon");
      xhr.send(formData);
    });
  }

  // Upload direct : des que la maitresse choisit/depose un fichier, il est
  // envoye et associe a l'item (pas de bouton de confirmation : la croix de
  // suppression permet de changer d'avis).
  function setPickedItemImageFile(itemId: string, file: File | null) {
    if (!file) {
      return;
    }

    const lowerName = file.name.toLowerCase();
    const isImageByMime = file.type.startsWith("image/");
    const isImageByExt = /\.(png|jpe?g|webp|gif)$/i.test(lowerName);

    if (!isImageByMime && !isImageByExt) {
      setStatus("Le fichier déposé doit être une image (PNG, JPG, WEBP, GIF).");
      return;
    }

    void handleAttachImageToItem(itemId, file);
  }

  async function handleAttachImageToItem(itemId: string, file: File) {
    if (!selectedPack) {
      setStatus("Sélectionne un pack avant d'ajouter une image.");
      return;
    }

    setItemImageUpload({ itemId, phase: "upload", percent: 0 });
    setStatus("Envoi de l'image...");

    try {
      const uploadedFileUrl = await uploadImageFile(file, itemId);
      if (!uploadedFileUrl) {
        return;
      }

      setItemImageUpload({ itemId, phase: "processing", percent: 100 });

      const response = await fetch(`/api/teacher/packs/${selectedPack.id}/items/${itemId}/assets`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageUrl: uploadedFileUrl,
          source: "upload",
        }),
      });

      const payload = (await response.json()) as {
        asset?: { id: string; imageUrl: string };
        fork?: ForkNotice | null;
        error?: string;
      };

      if (!response.ok || !payload.asset) {
        setStatus(payload.error ?? "Impossible d'associer l'image à l'item.");
        return;
      }

      if (await landOnFork(payload.fork)) {
        return;
      }

      setForkBanner(null);
      await loadPackDetail(selectedPack.id);
      setStatus("Image associée à l'item. Elle sera utilisée dans le PDF.");
      showItemImageToast(itemId, "Image associée.");
    } catch {
      setStatus("Erreur réseau pendant l'ajout de l'image.");
    } finally {
      setItemImageUpload(null);
    }
  }

  async function handleAttachGalleryImageToItem(itemId: string, imageUrl: string) {
    if (!selectedPack) {
      setStatus("Sélectionne un pack avant d'ajouter une image.");
      return;
    }

    setAttachingGalleryItemId(itemId);
    setStatus("Association de l'image catalogue...");

    try {
      const response = await fetch(`/api/teacher/packs/${selectedPack.id}/items/${itemId}/assets`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageUrl,
          source: "upload",
        }),
      });

      const payload = (await response.json()) as {
        asset?: { id: string; imageUrl: string };
        fork?: ForkNotice | null;
        error?: string;
      };

      if (!response.ok || !payload.asset) {
        setStatus(payload.error ?? "Impossible d'associer l'image catalogue.");
        return;
      }

      if (await landOnFork(payload.fork)) {
        return;
      }

      setForkBanner(null);
      await loadPackDetail(selectedPack.id);
      setStatus("Image catalogue associée.");
      showItemImageToast(itemId, "Image catalogue associée.");
    } catch {
      setStatus("Erreur réseau pendant l'association de l'image catalogue.");
    } finally {
      setAttachingGalleryItemId(null);
    }
  }

  async function handleRestoreOriginalImage(itemId: string) {
    if (!selectedPack) {
      setStatus("Sélectionne un pack avant de restaurer une image.");
      return;
    }

    const item = selectedPack.items.find((entry) => entry.id === itemId);
    if (!item?.catalogOriginalUrl) {
      setStatus("Aucune image d'origine catalogue trouvée pour ce mot.");
      return;
    }

    setRestoringItemImageId(itemId);
    setStatus("Restauration de l'image d'origine...");

    try {
      const response = await fetch(`/api/teacher/packs/${selectedPack.id}/items/${itemId}/assets`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageUrl: item.catalogOriginalUrl,
          source: "upload",
        }),
      });

      const payload = (await response.json()) as {
        asset?: { id: string; imageUrl: string };
        fork?: ForkNotice | null;
        error?: string;
      };

      if (!response.ok || !payload.asset) {
        setStatus(payload.error ?? "Impossible de remettre l'image d'origine.");
        return;
      }

      if (await landOnFork(payload.fork)) {
        return;
      }

      setForkBanner(null);
      await loadPackDetail(selectedPack.id);
      setStatus("Image d'origine restaurée.");
      showItemImageToast(itemId, "Image d'origine restaurée.");
    } catch {
      setStatus("Erreur réseau pendant la restauration de l'image.");
    } finally {
      setRestoringItemImageId(null);
    }
  }

  function openItemImageDeleteModal(itemId: string, assetId: string) {
    if (!selectedPack) {
      setStatus("Sélectionne un pack avant de supprimer une image.");
      return;
    }

    const itemLabel = selectedPack.items.find((item) => item.id === itemId)?.label ?? "cet item";
    setConfirmModal({
      kind: "delete-item-image",
      packId: selectedPack.id,
      itemId,
      assetId,
      itemLabel,
      catalogueTitle: selectedPack.isReadyMade ? selectedPack.title : null,
    });
  }

  async function handleRemoveItemImage(packId: string, itemId: string, assetId: string) {
    if (!packId) {
      setStatus("Sélectionne un pack avant de supprimer une image.");
      return;
    }

    setDeletingItemImageId(itemId);
    setStatus("Suppression de l'image de l'item...");

    try {
      const response = await fetch(
        `/api/teacher/packs/${packId}/items/${itemId}/assets/${assetId}`,
        {
          method: "DELETE",
        },
      );

      const payload = (await response.json()) as {
        deleted?: boolean;
        fileDeleted?: boolean;
        fileDeleteReason?:
          | "deleted"
          | "still_referenced"
          | "not_managed"
          | "delete_failed"
          | "catalog_protected";
        fork?: ForkNotice | null;
        error?: string;
      };

      if (!response.ok || !payload.deleted) {
        setStatus(payload.error ?? "Impossible de supprimer l'image de l'item.");
        return;
      }

      if (payload.fileDeleted) {
        notifyTeacherStorageChanged();
      }

      if (await landOnFork(payload.fork)) {
        return;
      }

      setForkBanner(null);
      await loadPackDetail(packId);

      if (payload.fileDeleted) {
        setStatus("Image retirée de l'item et supprimée du serveur.");
        showItemImageToast(itemId, "Image supprimée du serveur.");
        return;
      }

      if (payload.fileDeleteReason === "catalog_protected") {
        setStatus("Image retirée. Le fichier catalogue partagé est conservé.");
        showItemImageToast(itemId, "Image retirée. Catalogue conservé.");
        return;
      }

      if (payload.fileDeleteReason === "still_referenced") {
        setStatus("Image retirée de l'item. Fichier conservé (utilisé ailleurs).");
        showItemImageToast(itemId, "Image retirée. Fichier conservé ailleurs.", "warning");
        return;
      }

      if (payload.fileDeleteReason === "delete_failed") {
        setStatus("Image retirée de l'item, mais suppression fichier serveur échouée.");
        showItemImageToast(itemId, "Image retirée. Nettoyage serveur à vérifier.", "warning");
        return;
      }

      setStatus("Image retirée de l'item.");
      showItemImageToast(itemId, "Image retirée.");
    } catch {
      setStatus("Erreur réseau pendant la suppression de l'image.");
    } finally {
      setDeletingItemImageId(null);
    }
  }

  function closeConfirmModal() {
    if (isDeletingPack || deletingItemImageId) {
      return;
    }

    setConfirmModal(null);
  }

  async function confirmDangerAction() {
    if (!confirmModal) {
      return;
    }

    const currentModal = confirmModal;

    if (currentModal.kind === "delete-pack") {
      await runDeletePack(currentModal.packId, currentModal.packTitle);
      setConfirmModal((modal) =>
        modal?.kind === "delete-pack" && modal.packId === currentModal.packId ? null : modal,
      );
      return;
    }

    if (currentModal.kind === "delete-item") {
      await runDeleteItem(currentModal.packId, currentModal.itemId, currentModal.itemLabel);
      setConfirmModal((modal) =>
        modal?.kind === "delete-item" && modal.itemId === currentModal.itemId ? null : modal,
      );
      return;
    }

    await handleRemoveItemImage(currentModal.packId, currentModal.itemId, currentModal.assetId);
    setConfirmModal((modal) =>
      modal?.kind === "delete-item-image" && modal.itemId === currentModal.itemId ? null : modal,
    );
  }

  const isConfirmActionLoading =
    confirmModal?.kind === "delete-pack"
      ? isDeletingPack
      : confirmModal?.kind === "delete-item"
        ? deletingItemId === confirmModal.itemId
        : confirmModal?.kind === "delete-item-image"
          ? deletingItemImageId === confirmModal.itemId
          : false;
  const confirmCatalogueTitle =
    confirmModal && confirmModal.kind !== "delete-pack" ? confirmModal.catalogueTitle : null;
  const confirmActionLabel = isConfirmActionLoading
    ? confirmCatalogueTitle
      ? "Création de ta version..."
      : "Suppression..."
    : confirmCatalogueTitle
      ? "Oui, créer ma version"
      : "Oui, supprimer";

  if (!canManage) {
    return (
      <main className="w-full max-w-screen-2xl mx-auto px-4 py-8">
        <div
          className="rounded-[24px] border border-white/60 shadow-card"
          style={{
            background:
              "radial-gradient(circle at 14% 10%, rgba(255,255,255,0.55), transparent 32%), linear-gradient(150deg, rgba(255,252,245,0.97), rgba(245,236,220,0.96))",
            backdropFilter: "blur(8px)",
            padding: "40px 32px",
            display: "flex",
            flexDirection: "column",
            gap: "24px",
          }}
        >
          <div>
            <h1 className="font-title text-2xl font-bold" style={{ color: "#1c2857" }}>
              Packs de jeux
            </h1>
            <p className="text-sm" style={{ color: "#64748b", marginTop: "4px" }}>
              {status}
            </p>
          </div>
          <div>
            <Link
              href="/"
              className="rounded-xl text-sm font-bold text-white cursor-pointer transition-colors"
              style={{
                background: "linear-gradient(135deg, #8662af, #6b4d91)",
                padding: "10px 20px",
              }}
            >
              Retour à l&apos;accueil
            </Link>
          </div>
        </div>
      </main>
    );
  }

  return (
    <>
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

          {/* Status shown in collection component or atelier below */}
          {forkBanner ? (
            <p
              role="status"
              className="text-sm font-semibold rounded-xl"
              style={{
                color: "#1f7a5c",
                background: "rgba(99,198,168,0.18)",
                padding: "10px 14px",
                margin: 0,
              }}
            >
              {forkBanner}
            </p>
          ) : selectedPackId && status ? (
            <p className="text-sm" style={{ color: "#64748b" }}>
              {status}
            </p>
          ) : null}

          {!selectedPackId ? (
            <PackCollection
              readyMadePacks={readyMadePacks}
              personalPacks={personalPacks}
              isLoadingPacks={isLoadingPacks}
              status={status}
              isCreateFormOpen={isCreateFormOpen}
              setIsCreateFormOpen={setIsCreateFormOpen}
              createForm={createForm}
              setCreateForm={(updater) =>
                setCreateForm((previous) => {
                  const next = updater(previous);
                  return {
                    title: next.title,
                    description: next.description,
                    level: next.level as ResourceLevel,
                    subject: next.subject,
                    theme: next.theme as ResourceTheme,
                    status: next.status as PackStatus,
                  };
                })
              }
              subjects={subjects}
              levelOptions={levelOptions}
              themeOptions={themeOptions}
              statusOptions={statusOptions}
              statusLabel={(value) => statusLabel(value as PackStatus)}
              isCreatingPack={isCreatingPack}
              onCreatePack={() => void handleCreatePack()}
              onOpenPack={(packId) => {
                setForkBanner(null);
                setSelectedPackId(packId);
              }}
              onRefresh={() => void fetchPacks()}
              search={search}
              setSearch={setSearch}
            />
          ) : selectedPack ? (
            <PackAtelier
              selectedPack={selectedPack}
              isLoadingPackDetail={isLoadingPackDetail}
              statusLabel={statusLabel}
              formatShortDate={formatShortDate}
              onClose={handleCloseAtelier}
              isPackSettingsOpen={isPackSettingsOpen}
              setIsPackSettingsOpen={setIsPackSettingsOpen}
              editForm={editForm}
              setEditForm={setEditForm}
              subjects={subjects}
              levelOptions={levelOptions}
              themeOptions={themeOptions}
              statusOptions={statusOptions}
              isSavingPack={isSavingPack}
              isDeletingPack={isDeletingPack}
              canDeletePack={!selectedPack.isReadyMade || user?.role === "admin"}
              onSavePack={() => void handleSavePack()}
              onDeletePack={() => void handleDeletePack()}
              pdfParts={pdfParts}
              setPdfParts={setPdfParts}
              isDownloadingPdf={isDownloadingPdf}
              isRefreshingPdfPreview={isRefreshingPdfPreview}
              pdfPreviewUrl={pdfPreviewUrl}
              selectedPdfPartsCount={selectedPdfParts().length}
              onDownloadPdf={() => void handleDownloadPrintableKit()}
              onRefreshPdfPreview={() => void handleRefreshPdfPreview()}
              expandedItemId={expandedItemId}
              setExpandedItemId={setExpandedItemId}
              itemDrafts={itemDrafts}
              setItemDrafts={setItemDrafts}
              savingItemId={savingItemId}
              deletingItemId={deletingItemId}
              uploadingItemImageId={itemImageUpload?.itemId ?? null}
              itemImageUpload={itemImageUpload}
              deletingItemImageId={deletingItemImageId}
              itemImageToast={itemImageToast}
              dragOverItemId={dragOverItemId}
              setDragOverItemId={setDragOverItemId}
              onSaveItem={(itemId) => void handleSaveItem(itemId)}
              onDeleteItem={(itemId) => void handleDeleteItem(itemId)}
              onPickItemImage={(itemId, file) => setPickedItemImageFile(itemId, file)}
              onDeleteItemImage={(itemId, assetId) => openItemImageDeleteModal(itemId, assetId)}
              onAttachGalleryImage={(itemId, imageUrl) =>
                void handleAttachGalleryImageToItem(itemId, imageUrl)
              }
              onRestoreOriginalImage={(itemId) => void handleRestoreOriginalImage(itemId)}
              attachingGalleryItemId={attachingGalleryItemId}
              restoringItemImageId={restoringItemImageId}
              isAddMotOpen={isAddMotOpen}
              setIsAddMotOpen={setIsAddMotOpen}
              newItemForm={newItemForm}
              setNewItemForm={setNewItemForm}
              isAddingItem={isAddingItem}
              onAddItem={() => void handleAddItem()}
            />
          ) : (
            <div
              className="rounded-[16px]"
              style={{
                background: "rgba(255,255,255,0.7)",
                border: "1px solid rgba(255,255,255,0.8)",
                boxShadow: "0 2px 12px rgba(29,47,106,0.08)",
                padding: "40px 24px",
                display: "flex",
                flexDirection: "column",
                gap: "8px",
                alignItems: "center",
                textAlign: "center",
              }}
            >
              <h2 className="font-title font-bold text-lg" style={{ color: "#1c2857" }}>
                Chargement du pack...
              </h2>
              <p className="text-sm" style={{ color: "#64748b" }}>
                Si rien ne s&apos;affiche, reviens à « Mes packs » et rouvre le pack.
              </p>
            </div>
          )}
        </div>
      </main>

      {/* Confirm modal */}
      {confirmModal ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pack-confirm-title"
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(29,47,106,0.35)",
            backdropFilter: "blur(4px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 50,
            padding: "16px",
          }}
          onClick={closeConfirmModal}
        >
          <div
            className="rounded-[24px]"
            style={{
              background: "rgba(249,253,255,0.98)",
              boxShadow: "0 8px 40px rgba(29,47,106,0.18)",
              padding: "32px",
              maxWidth: "420px",
              width: "100%",
              display: "flex",
              flexDirection: "column",
              gap: "16px",
            }}
            onClick={(event) => event.stopPropagation()}
          >
            <h2
              id="pack-confirm-title"
              className="font-title font-bold text-lg"
              style={{ color: "#1c2857" }}
            >
              {confirmCopy(confirmModal).title}
            </h2>
            <p className="text-sm" style={{ color: "#64748b" }}>
              {confirmCopy(confirmModal).body}
            </p>
            <p className="text-sm" style={{ color: "#64748b" }}>
              {confirmCopy(confirmModal).detail}
            </p>
            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
              <button
                type="button"
                className="rounded-xl text-sm font-semibold cursor-pointer transition-colors disabled:opacity-60"
                style={{
                  background: "rgba(242,139,130,0.12)",
                  color: "#c0392b",
                  padding: "10px 20px",
                }}
                onClick={() => void confirmDangerAction()}
                disabled={isConfirmActionLoading}
              >
                {confirmActionLabel}
              </button>
              <button
                type="button"
                className="rounded-xl text-sm font-bold text-white cursor-pointer transition-colors disabled:opacity-60"
                style={{
                  background: "linear-gradient(135deg, #8662af, #6b4d91)",
                  padding: "10px 20px",
                }}
                onClick={closeConfirmModal}
                disabled={isConfirmActionLoading}
              >
                Annuler
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
