"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
import { PendingShareInbox } from "@/components/teacher/pending-share-inbox";
import {
  ResourceShareFields,
  type ShareSelection,
} from "@/components/teacher/resource-share-fields";
import { resourceThemeLabel } from "@/lib/packs/theme-label";
import { notifyTeacherStorageChanged } from "@/lib/teacher-storage-events";
import { persistPageSizePreference, resolvePageSizePreference } from "@/lib/ui/pageSizePreference";

const PdfViewer = dynamic(() => import("@/components/forum/pdf-viewer"), {
  ssr: false,
  loading: () => <p style={{ fontSize: "13px", color: "#94a3b8" }}>Chargement du PDF…</p>,
});

type AuthMode = "loading" | "guest" | "forbidden" | "auth";
type ResourceTab = "browse" | "add" | "edit";

type AuthUser = {
  id: string;
  email: string;
  role: "teacher" | "parent" | "admin";
  verified?: boolean;
};

type ResourceLevel = "Maternelle" | "CP" | "CE1" | "CE2" | "Mixte";
type ResourceSubject = "Addition" | "Soustraction" | "Multiplication" | "Couleurs" | "Mixte";
type ResourceTheme = "Fantasy" | "General";
type ResourceFileType = "pdf" | "zip" | "image";
type ResourceSort = "recent" | "name" | "fileType";

type TeacherResource = {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  level: ResourceLevel;
  subject: ResourceSubject;
  theme: ResourceTheme;
  fileUrl: string;
  fileType: ResourceFileType;
  isPublished: boolean;
  publishedAt: string | null;
  createdAt: string;
  createdBy: string;
  downloadCount: number;
  sharedWithMe: boolean;
  shareCount: number;
  author: {
    id: string;
    email: string;
    firstName: string | null;
    lastName: string | null;
  };
};

type ResourceDownload = {
  id: string;
  downloadedAt: string;
  resource: {
    id: string;
    title: string;
    level: ResourceLevel;
    subject: ResourceSubject;
    theme: ResourceTheme;
    fileType: ResourceFileType;
    fileUrl: string;
    slug: string;
  };
};

type FiltersState = {
  level: "" | ResourceLevel;
  subject: "" | ResourceSubject;
  theme: "" | ResourceTheme;
  fileType: "" | ResourceFileType;
  q: string;
  mine: boolean;
};

type ResourceFormState = {
  title: string;
  description: string;
  level: ResourceLevel;
  subject: ResourceSubject;
  theme: ResourceTheme;
  fileType: ResourceFileType;
  fileUrl: string;
  isPublished: boolean;
};

type EditFormState = ResourceFormState & {
  id: string;
};

type UploadPayload = {
  fileUrl: string;
  fileType: ResourceFileType;
  fileSize: number;
  originalName: string;
  code?: string;
  hint?: string;
};

const ACCEPTED_FILE_TYPES = ".pdf,.png,.jpg,.jpeg,.webp,.gif";
const RESOURCE_PAGE_SIZE_OPTIONS = [8, 12, 20] as const;
const DOWNLOAD_PAGE_SIZE_OPTIONS = [5, 10, 20] as const;
const DEFAULT_RESOURCE_PAGE_SIZE = RESOURCE_PAGE_SIZE_OPTIONS[0];
const DEFAULT_DOWNLOAD_PAGE_SIZE = DOWNLOAD_PAGE_SIZE_OPTIONS[0];
const DESKTOP_RESOURCE_PAGE_SIZE = RESOURCE_PAGE_SIZE_OPTIONS[2];
const DESKTOP_DOWNLOAD_PAGE_SIZE = DOWNLOAD_PAGE_SIZE_OPTIONS[2];
const RESOURCE_PAGE_SIZE_STORAGE_KEY = "usakoschool.teacher.resources.pageSize";
const DOWNLOADS_PAGE_SIZE_STORAGE_KEY = "usakoschool.teacher.downloads.pageSize";

const initialFilters: FiltersState = {
  level: "",
  subject: "",
  theme: "",
  fileType: "",
  q: "",
  mine: false,
};

const emptyShareSelection: ShareSelection = { userIds: [], groupIds: [], emails: [] };

const initialCreateForm: ResourceFormState = {
  title: "",
  description: "",
  level: "Maternelle",
  subject: "Addition",
  theme: "General",
  fileType: "pdf",
  fileUrl: "",
  isPublished: true,
};

const levelOptions: ResourceLevel[] = ["Maternelle", "CP", "CE1", "CE2", "Mixte"];
const subjectOptions: ResourceSubject[] = [
  "Addition",
  "Soustraction",
  "Multiplication",
  "Couleurs",
  "Mixte",
];
// Fantasy reste en base. Il n'est plus proposable dans les filtres ni à l'ajout.
const themeOptions: ResourceTheme[] = ["General"];
const fileTypeOptions: ResourceFileType[] = ["pdf", "zip", "image"];

function formatFileType(value: ResourceFileType) {
  if (value === "pdf") {
    return "PDF";
  }

  if (value === "zip") {
    return "ZIP";
  }

  return "Image";
}

function toEditForm(resource: TeacherResource): EditFormState {
  return {
    id: resource.id,
    title: resource.title,
    description: resource.description ?? "",
    level: resource.level,
    subject: resource.subject,
    theme: resource.theme,
    fileType: resource.fileType,
    fileUrl: resource.fileUrl,
    isPublished: resource.isPublished,
  };
}

function visibilityLabel(resource: TeacherResource, user: AuthUser | null) {
  if (resource.isPublished) {
    return "Tout le monde";
  }

  if (resource.sharedWithMe && resource.createdBy !== user?.id) {
    return "Partagée avec moi";
  }

  if (resource.shareCount > 0) {
    return "Partagée";
  }

  return "Privée";
}

function canEditResource(resource: TeacherResource, user: AuthUser | null) {
  if (!user) {
    return false;
  }

  return user.role === "admin" || resource.createdBy === user.id;
}

export default function TeacherResourcesPage() {
  const [authMode, setAuthMode] = useState<AuthMode>("loading");
  const [activeTab, setActiveTab] = useState<ResourceTab>("browse");
  const [user, setUser] = useState<AuthUser | null>(null);
  const [notice, setNotice] = useState("Vérification de la session...");
  const [resources, setResources] = useState<TeacherResource[]>([]);
  const [downloads, setDownloads] = useState<ResourceDownload[]>([]);
  const [filters, setFilters] = useState<FiltersState>(initialFilters);
  const [sort, setSort] = useState<ResourceSort>("recent");
  const [createShares, setCreateShares] = useState<ShareSelection>(emptyShareSelection);
  const [editShares, setEditShares] = useState<ShareSelection>(emptyShareSelection);
  const [editSharesResourceId, setEditSharesResourceId] = useState("");
  const [createForm, setCreateForm] = useState<ResourceFormState>(initialCreateForm);
  const [createUploadFile, setCreateUploadFile] = useState<File | null>(null);
  const [createUploadInputKey, setCreateUploadInputKey] = useState(0);
  const [selectedEditResourceId, setSelectedEditResourceId] = useState("");
  const [editForm, setEditForm] = useState<EditFormState | null>(null);
  const [editUploadFile, setEditUploadFile] = useState<File | null>(null);
  const [dragOverUploadZone, setDragOverUploadZone] = useState<"create" | "edit" | null>(null);
  const [createPreviewUrl, setCreatePreviewUrl] = useState<string | null>(null);
  const [editPreviewUrl, setEditPreviewUrl] = useState<string | null>(null);
  const [editUploadInputKey, setEditUploadInputKey] = useState(0);
  const [isLoadingResources, setIsLoadingResources] = useState(false);
  const [isLoadingDownloads, setIsLoadingDownloads] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [downloadingResourceId, setDownloadingResourceId] = useState<string | null>(null);
  const [copyingResourceId, setCopyingResourceId] = useState<string | null>(null);
  // Cible de la modale d'apercu : ressource serveur (URL API) ou fichier
  // local en attente d'upload (URL blob). Meme rendu dans les deux cas.
  const [previewTarget, setPreviewTarget] = useState<{
    url: string;
    fileType: "pdf" | "image";
    title: string;
  } | null>(null);
  const [resourcePage, setResourcePage] = useState(1);
  const [downloadsPage, setDownloadsPage] = useState(1);
  const [resourcePageSize, setResourcePageSize] = useState<number>(DEFAULT_RESOURCE_PAGE_SIZE);
  const [downloadsPageSize, setDownloadsPageSize] = useState<number>(DEFAULT_DOWNLOAD_PAGE_SIZE);
  const [hasResolvedResourcePageSizePreference, setHasResolvedResourcePageSizePreference] =
    useState(false);
  const [hasResolvedDownloadsPageSizePreference, setHasResolvedDownloadsPageSizePreference] =
    useState(false);

  const greeting = useMemo(() => {
    if (!user) {
      return "";
    }

    return user.role === "admin" ? "Administration des ressources" : "Bibliothèque de ressources";
  }, [user]);

  const editableResources = useMemo(
    () => resources.filter((resource) => canEditResource(resource, user)),
    [resources, user],
  );

  const totalResourcePages = useMemo(
    () => Math.max(1, Math.ceil(resources.length / resourcePageSize)),
    [resources.length, resourcePageSize],
  );

  const paginatedResources = useMemo(() => {
    const start = (resourcePage - 1) * resourcePageSize;
    return resources.slice(start, start + resourcePageSize);
  }, [resourcePage, resourcePageSize, resources]);

  const totalDownloadPages = useMemo(
    () => Math.max(1, Math.ceil(downloads.length / downloadsPageSize)),
    [downloads.length, downloadsPageSize],
  );

  const paginatedDownloads = useMemo(() => {
    const start = (downloadsPage - 1) * downloadsPageSize;
    return downloads.slice(start, start + downloadsPageSize);
  }, [downloads, downloadsPage, downloadsPageSize]);

  async function replaceResourceShares(resourceId: string, selection: ShareSelection) {
    const response = await fetch(`/api/teacher/resources/${resourceId}/shares`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(selection),
    });
    const payload = (await response.json()) as { error?: string };

    if (!response.ok) {
      return payload.error ?? "Impossible d'enregistrer le partage.";
    }

    return null;
  }

  async function fetchResources(activeFilters: FiltersState, activeSort: ResourceSort) {
    setIsLoadingResources(true);

    try {
      const params = new URLSearchParams();
      params.set("sort", activeSort);

      if (activeFilters.level) {
        params.set("level", activeFilters.level);
      }

      if (activeFilters.subject) {
        params.set("subject", activeFilters.subject);
      }

      if (activeFilters.theme) {
        params.set("theme", activeFilters.theme);
      }

      if (activeFilters.fileType) {
        params.set("fileType", activeFilters.fileType);
      }

      if (activeFilters.q.trim()) {
        params.set("q", activeFilters.q.trim());
      }

      if (activeFilters.mine) {
        params.set("mine", "1");
      }

      params.set("limit", "80");

      const response = await fetch(`/api/teacher/resources?${params.toString()}`);
      const payload = (await response.json()) as {
        resources?: TeacherResource[];
        error?: string;
      };

      if (!response.ok) {
        setNotice(payload.error ?? "Impossible de charger les ressources.");
        setResources([]);
        return;
      }

      setResources(payload.resources ?? []);
    } catch {
      setNotice("Erreur réseau pendant le chargement des ressources.");
      setResources([]);
    } finally {
      setIsLoadingResources(false);
    }
  }

  async function fetchDownloads() {
    setIsLoadingDownloads(true);

    try {
      const response = await fetch("/api/teacher/resources/downloads?limit=20");
      const payload = (await response.json()) as {
        downloads?: ResourceDownload[];
        error?: string;
      };

      if (!response.ok) {
        setNotice(payload.error ?? "Impossible de charger l'historique des téléchargements.");
        setDownloads([]);
        return;
      }

      setDownloads(payload.downloads ?? []);
    } catch {
      setNotice("Erreur réseau pendant le chargement de l'historique.");
      setDownloads([]);
    } finally {
      setIsLoadingDownloads(false);
    }
  }

  async function uploadResourceFile(file: File): Promise<UploadPayload | null> {
    const formData = new FormData();
    formData.set("file", file);

    const response = await fetch("/api/teacher/resources/upload", {
      method: "POST",
      body: formData,
    });

    const payload = (await response.json()) as UploadPayload & {
      error?: string;
    };

    if (!response.ok) {
      const details = [payload.error, payload.hint].filter(Boolean).join(" ");
      setNotice(details || "Impossible d'envoyer le fichier.");
      return null;
    }

    notifyTeacherStorageChanged();
    return payload;
  }

  useEffect(() => {
    let isCancelled = false;

    async function load() {
      try {
        const meResponse = await fetch("/api/auth/me");
        const mePayload = (await meResponse.json()) as { user: AuthUser | null };

        if (isCancelled) {
          return;
        }

        if (!mePayload.user) {
          setAuthMode("guest");
          setNotice("Connecte-toi pour accéder aux ressources des enseignants.");
          return;
        }

        setUser(mePayload.user);

        if (mePayload.user.role !== "admin" && mePayload.user.verified !== true) {
          setCreateForm((previous) => ({ ...previous, isPublished: false }));
        }

        setAuthMode("auth");
        setNotice("Chargement de la bibliothèque...");
        await Promise.all([fetchResources(initialFilters, "recent"), fetchDownloads()]);
        if (!isCancelled) {
          setNotice("Bibliothèque prête.");
        }
      } catch {
        if (isCancelled) {
          return;
        }

        setAuthMode("guest");
        setNotice("Connexion indisponible. Réessaie après le login.");
      }
    }

    void load();

    return () => {
      isCancelled = true;
    };
  }, []);

  useEffect(() => {
    if (authMode !== "auth") {
      setSelectedEditResourceId("");
      setEditForm(null);
      return;
    }

    if (editableResources.length === 0) {
      setSelectedEditResourceId("");
      setEditForm(null);
      return;
    }

    const selected =
      editableResources.find((resource) => resource.id === selectedEditResourceId) ??
      editableResources[0];

    if (selected.id !== selectedEditResourceId) {
      setSelectedEditResourceId(selected.id);
    }

    setEditForm((previous) => {
      if (previous?.id === selected.id) {
        return previous;
      }

      return toEditForm(selected);
    });
  }, [authMode, editableResources, selectedEditResourceId]);

  useEffect(() => {
    setResourcePage((previous) => Math.min(Math.max(previous, 1), totalResourcePages));
  }, [totalResourcePages]);

  useEffect(() => {
    setDownloadsPage((previous) => Math.min(Math.max(previous, 1), totalDownloadPages));
  }, [totalDownloadPages]);

  useEffect(() => {
    setResourcePage(1);
  }, [resourcePageSize]);

  useEffect(() => {
    setDownloadsPage(1);
  }, [downloadsPageSize]);

  useEffect(() => {
    const preferredPageSize = resolvePageSizePreference(
      RESOURCE_PAGE_SIZE_STORAGE_KEY,
      RESOURCE_PAGE_SIZE_OPTIONS,
      DEFAULT_RESOURCE_PAGE_SIZE,
      DESKTOP_RESOURCE_PAGE_SIZE,
    );
    setResourcePageSize(preferredPageSize);
    setHasResolvedResourcePageSizePreference(true);
  }, []);

  useEffect(() => {
    const preferredPageSize = resolvePageSizePreference(
      DOWNLOADS_PAGE_SIZE_STORAGE_KEY,
      DOWNLOAD_PAGE_SIZE_OPTIONS,
      DEFAULT_DOWNLOAD_PAGE_SIZE,
      DESKTOP_DOWNLOAD_PAGE_SIZE,
    );
    setDownloadsPageSize(preferredPageSize);
    setHasResolvedDownloadsPageSizePreference(true);
  }, []);

  useEffect(() => {
    if (!hasResolvedResourcePageSizePreference) {
      return;
    }

    persistPageSizePreference(RESOURCE_PAGE_SIZE_STORAGE_KEY, resourcePageSize);
  }, [hasResolvedResourcePageSizePreference, resourcePageSize]);

  useEffect(() => {
    if (!hasResolvedDownloadsPageSizePreference) {
      return;
    }

    persistPageSizePreference(DOWNLOADS_PAGE_SIZE_STORAGE_KEY, downloadsPageSize);
  }, [downloadsPageSize, hasResolvedDownloadsPageSizePreference]);

  async function onApplyFilters() {
    setResourcePage(1);
    await fetchResources(filters, sort);
    setNotice("Filtres appliqués.");
  }

  async function onChangeSort(nextSort: ResourceSort) {
    setSort(nextSort);
    setResourcePage(1);
    await fetchResources(filters, nextSort);
    setNotice("Tri appliqué.");
  }

  async function onResetFilters() {
    setResourcePage(1);
    setSort("recent");
    setFilters(initialFilters);
    await fetchResources(initialFilters, "recent");
    setNotice("Filtres réinitialisés.");
  }

  function isAcceptedResourceFile(file: File) {
    return (
      /\.(pdf|png|jpe?g|webp|gif)$/i.test(file.name.toLowerCase()) ||
      file.type === "application/pdf" ||
      file.type.startsWith("image/")
    );
  }

  function uploadDropZoneStyle(zone: "create" | "edit"): React.CSSProperties {
    const isActive = dragOverUploadZone === zone;
    return {
      display: "block",
      border: isActive ? "2px dashed #8662af" : "2px dashed rgba(134,98,175,0.3)",
      background: isActive ? "rgba(134,98,175,0.06)" : "rgba(255,255,255,0.5)",
      padding: "16px",
      textAlign: "center",
      transition: "all 0.15s",
    };
  }

  // Centralise la selection d'un fichier : met a jour le fichier ET son
  // apercu (object URL revoque a chaque remplacement pour eviter les fuites).
  function isPreviewableUploadFile(file: File) {
    return file.type.startsWith("image/") || file.type === "application/pdf";
  }

  function applyCreateUploadFile(file: File | null) {
    if (createPreviewUrl) {
      URL.revokeObjectURL(createPreviewUrl);
    }
    setCreatePreviewUrl(file && isPreviewableUploadFile(file) ? URL.createObjectURL(file) : null);
    setCreateUploadFile(file);
  }

  function applyEditUploadFile(file: File | null) {
    if (editPreviewUrl) {
      URL.revokeObjectURL(editPreviewUrl);
    }
    setEditPreviewUrl(file && isPreviewableUploadFile(file) ? URL.createObjectURL(file) : null);
    setEditUploadFile(file);
  }

  function openLocalFilePreview(file: File, url: string | null) {
    if (!url) {
      return;
    }
    setPreviewTarget({
      url,
      fileType: file.type === "application/pdf" ? "pdf" : "image",
      title: file.name,
    });
  }

  function clearCreateUploadFile() {
    applyCreateUploadFile(null);
    setCreateUploadInputKey((previous) => previous + 1);
  }

  function clearEditUploadFile() {
    applyEditUploadFile(null);
    setEditUploadInputKey((previous) => previous + 1);
  }

  function handleUploadZoneDrop(zone: "create" | "edit", file: File | null) {
    setDragOverUploadZone(null);
    if (!file) {
      return;
    }
    if (!isAcceptedResourceFile(file)) {
      setNotice("Le fichier déposé doit être un PDF ou une image (PNG, JPG, WEBP, GIF).");
      return;
    }
    if (zone === "create") {
      applyCreateUploadFile(file);
    } else {
      applyEditUploadFile(file);
    }
  }

  async function onCreateResource() {
    if (!createForm.title.trim()) {
      setNotice("Saisis un titre de ressource.");
      return;
    }

    if (!createUploadFile) {
      setNotice("Ajoute un fichier (PDF ou image).");
      return;
    }

    setIsCreating(true);
    setNotice("Création de la ressource...");

    try {
      setNotice("Upload du fichier en cours...");
      const upload = await uploadResourceFile(createUploadFile);

      if (!upload) {
        return;
      }

      const response = await fetch("/api/teacher/resources", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: createForm.title.trim(),
          description: createForm.description.trim() || undefined,
          level: createForm.level,
          subject: createForm.subject,
          theme: createForm.theme,
          fileUrl: upload.fileUrl,
          fileType: upload.fileType,
          isPublished: createForm.isPublished,
        }),
      });

      const payload = (await response.json()) as {
        resource?: TeacherResource;
        error?: string;
      };

      if (!response.ok) {
        setNotice(payload.error ?? "Impossible de créer la ressource.");
        return;
      }

      const createdResource = payload.resource;
      let shareError: string | null = null;

      if (
        createdResource &&
        (user?.role === "admin" || user?.verified === true) &&
        (createShares.userIds.length > 0 ||
          createShares.groupIds.length > 0 ||
          createShares.emails.length > 0)
      ) {
        shareError = await replaceResourceShares(createdResource.id, createShares);
      }

      setCreateForm(initialCreateForm);
      setCreateShares(emptyShareSelection);
      applyCreateUploadFile(null);
      setCreateUploadInputKey((previous) => previous + 1);
      await fetchResources(filters, sort);
      setNotice(
        shareError
          ? `Ressource créée : ${createdResource?.title ?? "sans titre"}. Partage non enregistré : ${shareError}`
          : `Ressource créée : ${createdResource?.title ?? "sans titre"}.`,
      );
    } catch {
      setNotice("Erreur réseau pendant la création de la ressource.");
    } finally {
      setIsCreating(false);
    }
  }

  function onSelectResourceForEdit(resourceId: string) {
    const selected = editableResources.find((resource) => resource.id === resourceId);

    if (!selected) {
      setNotice("Ressource introuvable pour édition.");
      return;
    }

    setSelectedEditResourceId(selected.id);
    setEditForm(toEditForm(selected));
    applyEditUploadFile(null);
    setEditUploadInputKey((previous) => previous + 1);
    setNotice(`Édition prête pour : ${selected.title}.`);
  }

  async function onUpdateResource() {
    if (!editForm) {
      setNotice("Choisis une ressource à modifier.");
      return;
    }

    if (!editForm.title.trim()) {
      setNotice("Le titre ne peut pas être vide.");
      return;
    }

    if (!editUploadFile && !editForm.fileUrl.trim()) {
      setNotice("Cette ressource n'a pas de fichier valide. Charge un nouveau fichier.");
      return;
    }

    setIsUpdating(true);
    setNotice("Mise à jour de la ressource...");

    try {
      let finalFileUrl = editForm.fileUrl.trim();
      let finalFileType = editForm.fileType;

      if (editUploadFile) {
        setNotice("Upload du nouveau fichier en cours...");
        const upload = await uploadResourceFile(editUploadFile);

        if (!upload) {
          return;
        }

        finalFileUrl = upload.fileUrl;
        finalFileType = upload.fileType;
      }

      const response = await fetch(`/api/teacher/resources/${editForm.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: editForm.title.trim(),
          description: editForm.description.trim() || null,
          level: editForm.level,
          subject: editForm.subject,
          theme: editForm.theme,
          fileUrl: finalFileUrl,
          fileType: finalFileType,
          isPublished: editForm.isPublished,
        }),
      });

      const payload = (await response.json()) as {
        resource?: TeacherResource;
        error?: string;
      };

      if (!response.ok || !payload.resource) {
        setNotice(payload.error ?? "Impossible de modifier la ressource.");
        return;
      }

      let shareNote = "";

      if (
        editSharesResourceId === editForm.id &&
        (user?.role === "admin" || user?.verified === true)
      ) {
        const shareError = await replaceResourceShares(editForm.id, editShares);
        shareNote = shareError ? ` Partage non enregistré : ${shareError}` : "";
      } else {
        shareNote = " Partages inchangés (rechargement encore en cours).";
      }

      applyEditUploadFile(null);
      setEditUploadInputKey((previous) => previous + 1);
      notifyTeacherStorageChanged();
      await fetchResources(filters, sort);
      setNotice(`Ressource mise à jour : ${payload.resource.title}.${shareNote}`);
    } catch {
      setNotice("Erreur réseau pendant la mise à jour.");
    } finally {
      setIsUpdating(false);
    }
  }

  async function onDeleteResource() {
    if (!editForm) {
      setNotice("Choisis une ressource à supprimer.");
      return;
    }

    const confirmed = window.confirm(
      `Supprimer la ressource "${editForm.title}" ? Cette action est définitive.`,
    );

    if (!confirmed) {
      return;
    }

    setIsDeleting(true);
    setNotice("Suppression de la ressource...");

    try {
      const response = await fetch(`/api/teacher/resources/${editForm.id}`, {
        method: "DELETE",
      });

      const payload = (await response.json()) as {
        deleted?: boolean;
        title?: string;
        error?: string;
      };

      if (!response.ok || !payload.deleted) {
        setNotice(payload.error ?? "Impossible de supprimer la ressource.");
        return;
      }

      applyEditUploadFile(null);
      setEditUploadInputKey((previous) => previous + 1);
      notifyTeacherStorageChanged();
      await Promise.all([fetchResources(filters, sort), fetchDownloads()]);
      setNotice(`Ressource supprimée : ${payload.title ?? editForm.title}.`);
    } catch {
      setNotice("Erreur réseau pendant la suppression.");
    } finally {
      setIsDeleting(false);
    }
  }

  async function onDownloadResource(resource: TeacherResource) {
    setDownloadingResourceId(resource.id);
    setNotice(`Préparation du téléchargement : ${resource.title}...`);

    try {
      const response = await fetch(`/api/teacher/resources/${resource.id}/download`, {
        method: "POST",
      });

      const payload = (await response.json()) as {
        downloadId?: string;
        downloadedAt?: string;
        resource?: {
          id: string;
          title: string;
          fileUrl: string;
          fileType: ResourceFileType;
          level: ResourceLevel;
          subject: ResourceSubject;
          theme: ResourceTheme;
        };
        error?: string;
      };

      if (!response.ok || !payload.resource) {
        setNotice(payload.error ?? "Téléchargement indisponible.");
        return;
      }

      setResources((previous) =>
        previous.map((item) =>
          item.id === resource.id ? { ...item, downloadCount: item.downloadCount + 1 } : item,
        ),
      );

      const downloadedResource = payload.resource;
      const downloadId = payload.downloadId;
      const downloadedAt = payload.downloadedAt;

      if (downloadId && downloadedAt && downloadedResource) {
        setDownloadsPage(1);
        setDownloads((previous) => {
          const optimisticEntry: ResourceDownload = {
            id: downloadId,
            downloadedAt,
            resource: {
              id: downloadedResource.id,
              title: downloadedResource.title,
              level: downloadedResource.level,
              subject: downloadedResource.subject,
              theme: downloadedResource.theme,
              fileType: downloadedResource.fileType,
              fileUrl: downloadedResource.fileUrl,
              slug: resource.slug,
            },
          };

          return [optimisticEntry, ...previous].slice(0, 20);
        });
      }

      void fetchDownloads();
      const forceDownloadLink = document.createElement("a");
      forceDownloadLink.href = `/api/teacher/resources/${resource.id}/download`;
      document.body.appendChild(forceDownloadLink);
      forceDownloadLink.click();
      forceDownloadLink.remove();

      setNotice(
        `Téléchargement lancé : ${payload.resource.title}. Historique mis à jour dans l'onglet Ressources disponibles.`,
      );
    } catch {
      setNotice("Erreur réseau pendant le téléchargement.");
    } finally {
      setDownloadingResourceId(null);
    }
  }

  async function onKeepCopy(resource: TeacherResource) {
    setCopyingResourceId(resource.id);
    setNotice(`Copie de « ${resource.title} »...`);

    try {
      const response = await fetch(`/api/teacher/resources/${resource.id}/keep-copy`, {
        method: "POST",
      });
      const payload = (await response.json()) as { error?: string; resource?: { title: string } };

      if (!response.ok || !payload.resource) {
        setNotice(payload.error ?? "Impossible de garder une copie.");
        return;
      }

      setNotice(
        `Copie enregistrée : ${payload.resource.title}. Elle est dans tes ressources et ne suit plus les mises à jour.`,
      );
      notifyTeacherStorageChanged();
      await fetchResources(filters, sort);
    } catch {
      setNotice("Erreur réseau pendant la copie.");
    } finally {
      setCopyingResourceId(null);
    }
  }

  const pillStyle = (type: ResourceFileType | "published" | "draft" | "shared") => {
    const map: Record<string, { background: string; color: string }> = {
      pdf: { background: "rgba(99,198,168,0.15)", color: "#2d9c7a" },
      zip: { background: "rgba(247,201,72,0.15)", color: "#b8860b" },
      image: { background: "rgba(134,98,175,0.12)", color: "#6b4d91" },
      published: { background: "rgba(99,198,168,0.15)", color: "#2d9c7a" },
      draft: { background: "rgba(247,201,72,0.15)", color: "#b8860b" },
      shared: { background: "rgba(134,98,175,0.12)", color: "#6b4d91" },
    };
    return map[type] ?? map.pdf;
  };

  const sectionCardStyle: React.CSSProperties = {
    background: "rgba(255,255,255,0.92)",
    backdropFilter: "blur(8px)",
    border: "1px solid rgba(255,255,255,0.8)",
    boxShadow: "0 2px 12px rgba(29,47,106,0.08)",
    borderRadius: "16px",
    padding: "24px",
    display: "flex",
    flexDirection: "column",
    gap: "16px",
  };

  const inputClassName =
    "w-full rounded-xl border border-slate-200 px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 transition-colors bg-white";
  const inputStyle: React.CSSProperties = { color: "#1c2857" };

  const labelClassName = "text-xs font-semibold uppercase tracking-wide";
  const labelStyle: React.CSSProperties = { color: "#94a3b8" };

  const fieldGroupStyle: React.CSSProperties = {
    display: "flex",
    flexDirection: "column",
    gap: "6px",
  };

  if (authMode === "loading" || authMode === "guest" || authMode === "forbidden") {
    return (
      <main className="w-full max-w-screen-2xl mx-auto px-4 py-8">
        <div className="teacher-chrome">
          <div>
            <h1 className="font-title text-2xl font-bold" style={{ color: "#1c2857" }}>
              Mes documents
            </h1>
            <p className="text-sm" style={{ color: "#64748b", marginTop: "4px" }}>
              Filtres niveau/matière/thème, upload, édition et historique des téléchargements.
            </p>
          </div>
          <p className="text-sm" style={{ color: "#64748b" }}>
            {notice}
          </p>
        </div>
      </main>
    );
  }

  return (
    <main
      className="w-full max-w-screen-2xl mx-auto px-4 py-8"
      style={{ display: "flex", flexDirection: "column", gap: "20px" }}
    >
      <div className="teacher-chrome">
        {/* Header */}
        <div>
          <h1 className="font-title text-2xl font-bold" style={{ color: "#1c2857" }}>
            Mes documents
          </h1>
          <p className="text-sm" style={{ color: "#64748b", marginTop: "4px" }}>
            {greeting} · {user?.email ?? "-"}
          </p>
        </div>

        {/* Notice */}
        <p className="text-sm" style={{ color: "#64748b" }}>
          {notice}
        </p>

        {/* Metrics row */}
        <div style={{ display: "flex", gap: "12px", flexWrap: "wrap" }}>
          <div
            style={{
              background: "rgba(255,255,255,0.92)",
              backdropFilter: "blur(8px)",
              border: "1px solid rgba(255,255,255,0.8)",
              boxShadow: "0 2px 12px rgba(29,47,106,0.08)",
              borderRadius: "16px",
              padding: "20px 16px",
              display: "flex",
              flexDirection: "column",
              gap: "4px",
              flex: "1",
              minWidth: "120px",
            }}
          >
            <span
              className="text-xs font-semibold uppercase tracking-wide"
              style={{ color: "#8662af" }}
            >
              Ressources
            </span>
            <span className="font-title text-2xl font-bold" style={{ color: "#1c2857" }}>
              {resources.length}
            </span>
          </div>
          <div
            style={{
              background: "rgba(255,255,255,0.92)",
              backdropFilter: "blur(8px)",
              border: "1px solid rgba(255,255,255,0.8)",
              boxShadow: "0 2px 12px rgba(29,47,106,0.08)",
              borderRadius: "16px",
              padding: "20px 16px",
              display: "flex",
              flexDirection: "column",
              gap: "4px",
              flex: "1",
              minWidth: "120px",
            }}
          >
            <span
              className="text-xs font-semibold uppercase tracking-wide"
              style={{ color: "#8662af" }}
            >
              Téléchargements
            </span>
            <span className="font-title text-2xl font-bold" style={{ color: "#1c2857" }}>
              {downloads.length}
            </span>
          </div>
          <div
            style={{
              background: "rgba(255,255,255,0.92)",
              backdropFilter: "blur(8px)",
              border: "1px solid rgba(255,255,255,0.8)",
              boxShadow: "0 2px 12px rgba(29,47,106,0.08)",
              borderRadius: "16px",
              padding: "20px 16px",
              display: "flex",
              flexDirection: "column",
              gap: "4px",
              flex: "1",
              minWidth: "120px",
            }}
          >
            <span
              className="text-xs font-semibold uppercase tracking-wide"
              style={{ color: "#8662af" }}
            >
              Modifiables
            </span>
            <span className="font-title text-2xl font-bold" style={{ color: "#1c2857" }}>
              {editableResources.length}
            </span>
          </div>
        </div>

        {/* Tab bar */}
        <div role="tablist" aria-label="Navigation ressources" className="teacher-tabs">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "browse"}
            className="flex-1 rounded-[10px] text-sm font-semibold cursor-pointer transition-all"
            style={
              activeTab === "browse"
                ? {
                    background: "#8662af",
                    color: "#fff",
                    boxShadow: "0 2px 8px rgba(134,98,175,0.3)",
                    padding: "10px 16px",
                  }
                : { color: "#64748b", padding: "10px 16px" }
            }
            onClick={() => setActiveTab("browse")}
          >
            Ressources disponibles
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "add"}
            className="flex-1 rounded-[10px] text-sm font-semibold cursor-pointer transition-all"
            style={
              activeTab === "add"
                ? {
                    background: "#8662af",
                    color: "#fff",
                    boxShadow: "0 2px 8px rgba(134,98,175,0.3)",
                    padding: "10px 16px",
                  }
                : { color: "#64748b", padding: "10px 16px" }
            }
            onClick={() => setActiveTab("add")}
          >
            Ajouter
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "edit"}
            className="flex-1 rounded-[10px] text-sm font-semibold cursor-pointer transition-all"
            style={
              activeTab === "edit"
                ? {
                    background: "#8662af",
                    color: "#fff",
                    boxShadow: "0 2px 8px rgba(134,98,175,0.3)",
                    padding: "10px 16px",
                  }
                : { color: "#64748b", padding: "10px 16px" }
            }
            onClick={() => setActiveTab("edit")}
          >
            Modifier &amp; supprimer
          </button>
        </div>
      </div>

      {/* ── BROWSE TAB ── */}
      {activeTab === "browse" ? (
        <>
          <PendingShareInbox />
          {/* Filters card */}
          <div style={sectionCardStyle}>
            <h2 className="font-title font-bold text-lg" style={{ color: "#1c2857" }}>
              Filtres
            </h2>

            <div style={{ display: "flex", gap: "12px", flexWrap: "wrap" }}>
              <div style={{ ...fieldGroupStyle, flex: "1", minWidth: "130px" }}>
                <label htmlFor="filter-level" className={labelClassName} style={labelStyle}>
                  Niveau
                </label>
                <select
                  id="filter-level"
                  className={inputClassName}
                  style={inputStyle}
                  value={filters.level}
                  onChange={(event) =>
                    setFilters((previous) => ({
                      ...previous,
                      level: event.target.value as FiltersState["level"],
                    }))
                  }
                >
                  <option value="">Tous</option>
                  {levelOptions.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </div>

              <div style={{ ...fieldGroupStyle, flex: "1", minWidth: "130px" }}>
                <label htmlFor="filter-subject" className={labelClassName} style={labelStyle}>
                  Matière
                </label>
                <select
                  id="filter-subject"
                  className={inputClassName}
                  style={inputStyle}
                  value={filters.subject}
                  onChange={(event) =>
                    setFilters((previous) => ({
                      ...previous,
                      subject: event.target.value as FiltersState["subject"],
                    }))
                  }
                >
                  <option value="">Toutes</option>
                  {subjectOptions.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </div>

              <div style={{ ...fieldGroupStyle, flex: "1", minWidth: "130px" }}>
                <label htmlFor="filter-theme" className={labelClassName} style={labelStyle}>
                  Thème
                </label>
                <select
                  id="filter-theme"
                  className={inputClassName}
                  style={inputStyle}
                  value={filters.theme}
                  onChange={(event) =>
                    setFilters((previous) => ({
                      ...previous,
                      theme: event.target.value as FiltersState["theme"],
                    }))
                  }
                >
                  <option value="">Tous</option>
                  {themeOptions.map((option) => (
                    <option key={option} value={option}>
                      {resourceThemeLabel(option)}
                    </option>
                  ))}
                </select>
              </div>

              <div style={{ ...fieldGroupStyle, flex: "1", minWidth: "130px" }}>
                <label htmlFor="filter-file-type" className={labelClassName} style={labelStyle}>
                  Type fichier
                </label>
                <select
                  id="filter-file-type"
                  className={inputClassName}
                  style={inputStyle}
                  value={filters.fileType}
                  onChange={(event) =>
                    setFilters((previous) => ({
                      ...previous,
                      fileType: event.target.value as FiltersState["fileType"],
                    }))
                  }
                >
                  <option value="">Tous</option>
                  {fileTypeOptions.map((option) => (
                    <option key={option} value={option}>
                      {formatFileType(option)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div style={fieldGroupStyle}>
              <label htmlFor="filter-search" className={labelClassName} style={labelStyle}>
                Recherche
              </label>
              <input
                id="filter-search"
                className={inputClassName}
                style={inputStyle}
                value={filters.q}
                onChange={(event) =>
                  setFilters((previous) => ({ ...previous, q: event.target.value }))
                }
                placeholder="Titre ou description"
              />
            </div>

            <label
              className="text-sm cursor-pointer"
              style={{ display: "flex", alignItems: "center", gap: "8px", color: "#1c2857" }}
            >
              <input
                type="checkbox"
                checked={filters.mine}
                onChange={(event) =>
                  setFilters((previous) => ({ ...previous, mine: event.target.checked }))
                }
              />
              Mes ressources uniquement
            </label>

            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
              <button
                type="button"
                className="rounded-xl text-sm font-bold text-white cursor-pointer transition-colors disabled:opacity-60"
                style={{
                  background: "linear-gradient(135deg, #8662af, #6b4d91)",
                  padding: "10px 20px",
                }}
                onClick={() => void onApplyFilters()}
              >
                Appliquer les filtres
              </button>
              <button
                type="button"
                className="rounded-xl text-sm font-bold cursor-pointer transition-colors disabled:opacity-60"
                style={{ background: "#f7c948", color: "#1c2857", padding: "10px 20px" }}
                onClick={() => void onResetFilters()}
              >
                Réinitialiser
              </button>
            </div>
          </div>

          {/* Resources section */}
          <div style={sectionCardStyle}>
            <div style={{ display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
              <h2 className="font-title font-bold text-lg" style={{ color: "#1c2857", flex: "1" }}>
                Ressources disponibles
              </h2>
              <label
                htmlFor="resource-sort"
                className="text-xs font-semibold"
                style={{ display: "flex", alignItems: "center", gap: "8px", color: "#94a3b8" }}
              >
                Trier
                <select
                  id="resource-sort"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:outline-none"
                  style={{ color: "#1c2857" }}
                  value={sort}
                  onChange={(event) => void onChangeSort(event.target.value as ResourceSort)}
                >
                  <option value="recent">Date récente</option>
                  <option value="name">Nom (A à Z)</option>
                  <option value="fileType">Type de fichier</option>
                </select>
              </label>
              {isLoadingResources ? (
                <span className="text-sm" style={{ color: "#94a3b8" }}>
                  Chargement...
                </span>
              ) : null}
            </div>

            {resources.length === 0 ? (
              <p className="text-sm" style={{ color: "#64748b" }}>
                Aucune ressource pour ces filtres. Tu peux en ajouter depuis l&apos;onglet Ajouter.
              </p>
            ) : (
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))",
                  gap: "12px",
                }}
              >
                {paginatedResources.map((resource) => (
                  <div
                    key={resource.id}
                    style={{
                      background: "rgba(255,255,255,0.92)",
                      backdropFilter: "blur(8px)",
                      border: "1px solid rgba(255,255,255,0.8)",
                      boxShadow: "0 2px 12px rgba(29,47,106,0.08)",
                      borderRadius: "16px",
                      padding: "20px",
                      display: "flex",
                      flexDirection: "column",
                      gap: "10px",
                    }}
                  >
                    <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                      <span
                        className="text-xs font-semibold rounded-full"
                        style={{ padding: "3px 10px", ...pillStyle(resource.fileType) }}
                      >
                        {formatFileType(resource.fileType)}
                      </span>
                      <span
                        className="text-xs font-semibold rounded-full"
                        style={{
                          padding: "3px 10px",
                          ...pillStyle(
                            resource.isPublished
                              ? "published"
                              : visibilityLabel(resource, user) === "Privée"
                                ? "draft"
                                : "shared",
                          ),
                        }}
                      >
                        {visibilityLabel(resource, user)}
                      </span>
                    </div>

                    <h3
                      className="font-semibold text-sm truncate"
                      style={{ color: "#1c2857", margin: 0 }}
                      title={resource.title}
                    >
                      {resource.title}
                    </h3>

                    <p className="text-xs" style={{ color: "#64748b", margin: 0 }}>
                      {resource.level} · {resource.subject} · {resourceThemeLabel(resource.theme)}
                    </p>

                    <p className="text-xs" style={{ color: "#94a3b8", margin: 0 }}>
                      {resource.downloadCount} téléchargement(s) · Auteur :{" "}
                      {resource.author.firstName || resource.author.lastName
                        ? `${resource.author.firstName ?? ""} ${resource.author.lastName ?? ""}`.trim()
                        : resource.author.email}
                    </p>

                    {resource.description ? (
                      <p className="text-xs" style={{ color: "#64748b", margin: 0 }}>
                        {resource.description}
                      </p>
                    ) : null}

                    {resource.sharedWithMe ? (
                      <p className="text-xs" style={{ color: "#64748b", margin: 0 }}>
                        Cette fiche suit les mises à jour. Garde une copie pour une version fixe.
                      </p>
                    ) : null}

                    <div
                      style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginTop: "4px" }}
                    >
                      {resource.fileType !== "zip" ? (
                        <button
                          type="button"
                          className="rounded-xl text-sm font-semibold cursor-pointer transition-colors"
                          style={{
                            background: "rgba(99,198,168,0.14)",
                            color: "#2d9c7a",
                            padding: "10px 20px",
                          }}
                          onClick={() =>
                            setPreviewTarget({
                              url: `/api/teacher/resources/${resource.id}/preview`,
                              fileType: resource.fileType === "pdf" ? "pdf" : "image",
                              title: resource.title,
                            })
                          }
                        >
                          👁️ Aperçu
                        </button>
                      ) : null}
                      <button
                        type="button"
                        className="rounded-xl text-sm font-bold text-white cursor-pointer transition-colors disabled:opacity-60"
                        style={{
                          background: "linear-gradient(135deg, #8662af, #6b4d91)",
                          padding: "10px 20px",
                        }}
                        disabled={downloadingResourceId === resource.id}
                        onClick={() => void onDownloadResource(resource)}
                      >
                        {downloadingResourceId === resource.id ? "Ouverture..." : "Télécharger"}
                      </button>
                      {canEditResource(resource, user) ? (
                        <button
                          type="button"
                          className="rounded-xl text-sm font-semibold cursor-pointer transition-colors disabled:opacity-60"
                          style={{
                            background: "rgba(134,98,175,0.1)",
                            color: "#6b4d91",
                            padding: "10px 20px",
                          }}
                          onClick={() => {
                            onSelectResourceForEdit(resource.id);
                            setActiveTab("edit");
                          }}
                        >
                          Modifier
                        </button>
                      ) : null}
                      {resource.sharedWithMe ? (
                        <button
                          type="button"
                          className="rounded-xl text-sm font-semibold cursor-pointer transition-colors disabled:opacity-60"
                          style={{
                            background: "rgba(247,201,72,0.28)",
                            color: "#1c2857",
                            padding: "10px 20px",
                          }}
                          disabled={copyingResourceId === resource.id}
                          onClick={() => void onKeepCopy(resource)}
                        >
                          {copyingResourceId === resource.id ? "Copie..." : "Garder une copie"}
                        </button>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Resources pagination */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "12px",
                flexWrap: "wrap",
                marginTop: "4px",
              }}
            >
              <label
                htmlFor="resources-page-size"
                className="text-xs font-semibold"
                style={{ display: "flex", alignItems: "center", gap: "6px", color: "#94a3b8" }}
              >
                Par page
                <select
                  id="resources-page-size"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:outline-none"
                  style={{ color: "#1c2857" }}
                  value={resourcePageSize}
                  onChange={(event) => setResourcePageSize(Number(event.target.value))}
                >
                  {RESOURCE_PAGE_SIZE_OPTIONS.map((size) => (
                    <option key={size} value={size}>
                      {size}
                    </option>
                  ))}
                </select>
              </label>
              <span className="text-sm" style={{ color: "#64748b", flex: "1" }}>
                Page {resourcePage}/{totalResourcePages} · {resources.length} ressource(s)
              </span>
              <button
                type="button"
                className="rounded-xl text-sm font-semibold cursor-pointer transition-colors disabled:opacity-60"
                style={{
                  background: "rgba(134,98,175,0.1)",
                  color: "#6b4d91",
                  padding: "10px 20px",
                }}
                onClick={() => setResourcePage((previous) => Math.max(1, previous - 1))}
                disabled={resourcePage <= 1}
              >
                Précédent
              </button>
              <button
                type="button"
                className="rounded-xl text-sm font-semibold cursor-pointer transition-colors disabled:opacity-60"
                style={{
                  background: "rgba(134,98,175,0.1)",
                  color: "#6b4d91",
                  padding: "10px 20px",
                }}
                onClick={() =>
                  setResourcePage((previous) => Math.min(totalResourcePages, previous + 1))
                }
                disabled={resourcePage >= totalResourcePages}
              >
                Suivant
              </button>
            </div>
          </div>

          {/* Downloads history */}
          <div style={sectionCardStyle}>
            <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
              <h2 className="font-title font-bold text-lg" style={{ color: "#1c2857", flex: "1" }}>
                Historique des téléchargements
              </h2>
              {isLoadingDownloads ? (
                <span className="text-sm" style={{ color: "#94a3b8" }}>
                  Chargement...
                </span>
              ) : null}
            </div>

            {downloads.length === 0 ? (
              <p className="text-sm" style={{ color: "#64748b" }}>
                Aucun téléchargement enregistré pour l&apos;instant.
              </p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                {paginatedDownloads.map((download) => (
                  <div
                    key={download.id}
                    style={{
                      background: "rgba(255,255,255,0.92)",
                      backdropFilter: "blur(8px)",
                      border: "1px solid rgba(255,255,255,0.8)",
                      borderRadius: "12px",
                      padding: "14px 16px",
                      display: "flex",
                      flexDirection: "column",
                      gap: "4px",
                    }}
                  >
                    <span className="text-sm font-semibold" style={{ color: "#1c2857" }}>
                      {download.resource.title}
                    </span>
                    <span className="text-xs" style={{ color: "#64748b" }}>
                      {download.resource.level} · {download.resource.subject} ·{" "}
                      {resourceThemeLabel(download.resource.theme)} ·{" "}
                      {formatFileType(download.resource.fileType)}
                    </span>
                    <span className="text-xs" style={{ color: "#94a3b8" }}>
                      {new Date(download.downloadedAt).toLocaleString("fr-FR")}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {/* Downloads pagination */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "12px",
                flexWrap: "wrap",
              }}
            >
              <label
                htmlFor="downloads-page-size"
                className="text-xs font-semibold"
                style={{ display: "flex", alignItems: "center", gap: "6px", color: "#94a3b8" }}
              >
                Par page
                <select
                  id="downloads-page-size"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:outline-none"
                  style={{ color: "#1c2857" }}
                  value={downloadsPageSize}
                  onChange={(event) => setDownloadsPageSize(Number(event.target.value))}
                >
                  {DOWNLOAD_PAGE_SIZE_OPTIONS.map((size) => (
                    <option key={size} value={size}>
                      {size}
                    </option>
                  ))}
                </select>
              </label>
              <span className="text-sm" style={{ color: "#64748b", flex: "1" }}>
                Page {downloadsPage}/{totalDownloadPages} · {downloads.length} téléchargement(s)
              </span>
              <button
                type="button"
                className="rounded-xl text-sm font-semibold cursor-pointer transition-colors disabled:opacity-60"
                style={{
                  background: "rgba(134,98,175,0.1)",
                  color: "#6b4d91",
                  padding: "10px 20px",
                }}
                onClick={() => setDownloadsPage((previous) => Math.max(1, previous - 1))}
                disabled={downloadsPage <= 1}
              >
                Précédent
              </button>
              <button
                type="button"
                className="rounded-xl text-sm font-semibold cursor-pointer transition-colors disabled:opacity-60"
                style={{
                  background: "rgba(134,98,175,0.1)",
                  color: "#6b4d91",
                  padding: "10px 20px",
                }}
                onClick={() =>
                  setDownloadsPage((previous) => Math.min(totalDownloadPages, previous + 1))
                }
                disabled={downloadsPage >= totalDownloadPages}
              >
                Suivant
              </button>
            </div>
          </div>
        </>
      ) : null}

      {/* ── ADD TAB ── */}
      {activeTab === "add" ? (
        <div style={sectionCardStyle}>
          <h2 className="font-title font-bold text-lg" style={{ color: "#1c2857" }}>
            Ajouter une ressource
          </h2>

          <div style={fieldGroupStyle}>
            <label htmlFor="resource-title" className={labelClassName} style={labelStyle}>
              Titre
            </label>
            <input
              id="resource-title"
              className={inputClassName}
              style={inputStyle}
              value={createForm.title}
              onChange={(event) =>
                setCreateForm((previous) => ({ ...previous, title: event.target.value }))
              }
              placeholder="Fiche additions magiques 1 à 10"
            />
          </div>

          <div style={fieldGroupStyle}>
            <label htmlFor="resource-description" className={labelClassName} style={labelStyle}>
              Description (optionnelle)
            </label>
            <textarea
              id="resource-description"
              className={inputClassName}
              style={inputStyle}
              rows={3}
              value={createForm.description}
              onChange={(event) =>
                setCreateForm((previous) => ({ ...previous, description: event.target.value }))
              }
              placeholder="Coloriage + calcul mental, niveau CP"
            />
          </div>

          <div style={{ display: "flex", gap: "12px", flexWrap: "wrap" }}>
            <div style={{ ...fieldGroupStyle, flex: "1", minWidth: "130px" }}>
              <label htmlFor="resource-level" className={labelClassName} style={labelStyle}>
                Niveau
              </label>
              <select
                id="resource-level"
                className={inputClassName}
                style={inputStyle}
                value={createForm.level}
                onChange={(event) =>
                  setCreateForm((previous) => ({
                    ...previous,
                    level: event.target.value as ResourceLevel,
                  }))
                }
              >
                {levelOptions.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </div>

            <div style={{ ...fieldGroupStyle, flex: "1", minWidth: "130px" }}>
              <label htmlFor="resource-subject" className={labelClassName} style={labelStyle}>
                Matière
              </label>
              <select
                id="resource-subject"
                className={inputClassName}
                style={inputStyle}
                value={createForm.subject}
                onChange={(event) =>
                  setCreateForm((previous) => ({
                    ...previous,
                    subject: event.target.value as ResourceSubject,
                  }))
                }
              >
                {subjectOptions.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </div>

            <div style={{ ...fieldGroupStyle, flex: "1", minWidth: "130px" }}>
              <label htmlFor="resource-theme" className={labelClassName} style={labelStyle}>
                Thème
              </label>
              <select
                id="resource-theme"
                className={inputClassName}
                style={inputStyle}
                value={createForm.theme}
                onChange={(event) =>
                  setCreateForm((previous) => ({
                    ...previous,
                    theme: event.target.value as ResourceTheme,
                  }))
                }
              >
                {createForm.theme === "Fantasy" ? (
                  <option value="Fantasy" hidden>
                    {resourceThemeLabel("Fantasy")}
                  </option>
                ) : null}
                {themeOptions.map((option) => (
                  <option key={option} value={option}>
                    {resourceThemeLabel(option)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div style={fieldGroupStyle}>
            <label htmlFor="resource-upload" className={labelClassName} style={labelStyle}>
              Charger un fichier (PDF ou image)
            </label>
            <input
              key={createUploadInputKey}
              id="resource-upload"
              type="file"
              accept={ACCEPTED_FILE_TYPES}
              style={{ display: "none" }}
              onChange={(event) => applyCreateUploadFile(event.target.files?.[0] ?? null)}
            />
            <label
              htmlFor="resource-upload"
              className="rounded-xl cursor-pointer"
              style={uploadDropZoneStyle("create")}
              onDragOver={(event) => {
                event.preventDefault();
                event.dataTransfer.dropEffect = "copy";
                if (dragOverUploadZone !== "create") {
                  setDragOverUploadZone("create");
                }
              }}
              onDragLeave={(event) => {
                event.preventDefault();
                if (dragOverUploadZone === "create") {
                  setDragOverUploadZone(null);
                }
              }}
              onDrop={(event) => {
                event.preventDefault();
                handleUploadZoneDrop("create", event.dataTransfer.files?.[0] ?? null);
              }}
            >
              <p className="text-sm font-semibold" style={{ color: "#6b4d91" }}>
                Glisse ton fichier ici
              </p>
              <p className="text-xs" style={{ color: "#94a3b8", marginTop: "2px" }}>
                ou clique pour choisir (PDF, PNG, JPG, WEBP, GIF)
              </p>
            </label>
            {createUploadFile ? (
              <div
                className="rounded-xl"
                style={{
                  position: "relative",
                  display: "flex",
                  alignItems: "center",
                  gap: "12px",
                  padding: "10px 44px 10px 12px",
                  background: "rgba(255,255,255,0.92)",
                  backdropFilter: "blur(8px)",
                  border: "1px solid rgba(134,98,175,0.25)",
                }}
              >
                {createUploadFile.type.startsWith("image/") && createPreviewUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element -- apercu local (blob:), non optimisable par next/image
                  <img
                    src={createPreviewUrl}
                    alt={`Aperçu de ${createUploadFile.name}`}
                    style={{
                      width: "64px",
                      height: "64px",
                      objectFit: "cover",
                      borderRadius: "10px",
                      flexShrink: 0,
                    }}
                  />
                ) : (
                  <span style={{ fontSize: "30px", flexShrink: 0 }} aria-hidden="true">
                    📄
                  </span>
                )}
                <div style={{ minWidth: 0 }}>
                  <p
                    className="text-sm font-semibold"
                    style={{
                      color: "#1c2857",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {createUploadFile.name}
                  </p>
                  <p className="text-xs" style={{ color: "#94a3b8" }}>
                    {Math.ceil(createUploadFile.size / 1024)} Ko
                  </p>
                  {createPreviewUrl ? (
                    <button
                      type="button"
                      className="rounded-xl text-xs font-semibold cursor-pointer transition-colors"
                      style={{
                        background: "rgba(99,198,168,0.14)",
                        color: "#2d9c7a",
                        padding: "6px 12px",
                        marginTop: "6px",
                        border: "none",
                      }}
                      onClick={() => openLocalFilePreview(createUploadFile, createPreviewUrl)}
                    >
                      👁️ Aperçu
                    </button>
                  ) : null}
                </div>
                <button
                  type="button"
                  aria-label="Retirer le fichier sélectionné"
                  title="Retirer le fichier"
                  onClick={clearCreateUploadFile}
                  style={{
                    position: "absolute",
                    top: "8px",
                    right: "8px",
                    width: "24px",
                    height: "24px",
                    borderRadius: "50%",
                    border: "none",
                    cursor: "pointer",
                    background: "rgba(192,57,43,0.12)",
                    color: "#c0392b",
                    fontWeight: 700,
                    lineHeight: 1,
                  }}
                >
                  ✕
                </button>
              </div>
            ) : (
              <p className="text-xs" style={{ color: "#94a3b8" }}>
                Le fichier est stocké en mode sécurisé et téléchargé via l&apos;API.
              </p>
            )}
          </div>

          <label
            className="text-sm cursor-pointer"
            style={{ display: "flex", alignItems: "center", gap: "8px", color: "#1c2857" }}
          >
            <input
              type="checkbox"
              checked={createForm.isPublished}
              disabled={user?.role !== "admin" && user?.verified !== true}
              onChange={(event) =>
                setCreateForm((previous) => ({
                  ...previous,
                  isPublished: event.target.checked,
                }))
              }
            />
            Visible par tout le monde
          </label>
          <p className="text-xs" style={{ color: "#94a3b8", margin: 0 }}>
            {user?.role === "parent"
              ? "Le partage et le forum sont réservés aux enseignants vérifiés."
              : user?.role !== "admin" && user?.verified !== true
                ? "La bibliothèque Tout le monde est réservée aux enseignants vérifiés."
                : "Bibliothèque de tous les enseignants. Sinon la ressource reste privée, ou limitée aux contacts et groupes choisis."}
          </p>

          <ResourceShareFields
            resourceId={null}
            value={createShares}
            onChange={setCreateShares}
            lockedMessage={
              user?.role === "parent"
                ? "Le partage et le forum sont réservés aux enseignants vérifiés."
                : user?.role !== "admin" && user?.verified !== true
                  ? "Les partages sont réservés aux comptes vérifiés."
                  : undefined
            }
            showVerifyLink={user?.role === "teacher" && user?.verified !== true}
          />

          <div style={{ display: "flex", gap: "8px" }}>
            <button
              type="button"
              className="rounded-xl text-sm font-bold text-white cursor-pointer transition-colors disabled:opacity-60"
              style={{
                background: "linear-gradient(135deg, #8662af, #6b4d91)",
                padding: "10px 20px",
              }}
              disabled={isCreating}
              onClick={onCreateResource}
            >
              {isCreating ? "Création..." : "Créer la ressource"}
            </button>
          </div>
        </div>
      ) : null}

      {/* ── EDIT TAB ── */}
      {activeTab === "edit" ? (
        <div id="resource-editor" style={sectionCardStyle}>
          <h2 className="font-title font-bold text-lg" style={{ color: "#1c2857" }}>
            Modifier / supprimer une ressource
          </h2>

          {editableResources.length === 0 ? (
            <p className="text-sm" style={{ color: "#64748b" }}>
              Aucune ressource modifiable dans les filtres actuels.
            </p>
          ) : (
            <>
              <div style={fieldGroupStyle}>
                <label htmlFor="edit-resource-select" className={labelClassName} style={labelStyle}>
                  Ressource à modifier
                </label>
                <select
                  id="edit-resource-select"
                  className={inputClassName}
                  style={inputStyle}
                  value={selectedEditResourceId}
                  onChange={(event) => onSelectResourceForEdit(event.target.value)}
                >
                  {editableResources.map((resource) => (
                    <option key={resource.id} value={resource.id}>
                      {resource.title} ({resource.level} · {resource.subject})
                    </option>
                  ))}
                </select>
              </div>

              {editForm ? (
                <>
                  <div style={fieldGroupStyle}>
                    <label
                      htmlFor="edit-resource-title"
                      className={labelClassName}
                      style={labelStyle}
                    >
                      Titre
                    </label>
                    <input
                      id="edit-resource-title"
                      className={inputClassName}
                      style={inputStyle}
                      value={editForm.title}
                      onChange={(event) =>
                        setEditForm((previous) =>
                          previous ? { ...previous, title: event.target.value } : previous,
                        )
                      }
                    />
                  </div>

                  <div style={fieldGroupStyle}>
                    <label
                      htmlFor="edit-resource-description"
                      className={labelClassName}
                      style={labelStyle}
                    >
                      Description
                    </label>
                    <textarea
                      id="edit-resource-description"
                      className={inputClassName}
                      style={inputStyle}
                      rows={3}
                      value={editForm.description}
                      onChange={(event) =>
                        setEditForm((previous) =>
                          previous ? { ...previous, description: event.target.value } : previous,
                        )
                      }
                    />
                  </div>

                  <div style={{ display: "flex", gap: "12px", flexWrap: "wrap" }}>
                    <div style={{ ...fieldGroupStyle, flex: "1", minWidth: "130px" }}>
                      <label
                        htmlFor="edit-resource-level"
                        className={labelClassName}
                        style={labelStyle}
                      >
                        Niveau
                      </label>
                      <select
                        id="edit-resource-level"
                        className={inputClassName}
                        style={inputStyle}
                        value={editForm.level}
                        onChange={(event) =>
                          setEditForm((previous) =>
                            previous
                              ? { ...previous, level: event.target.value as ResourceLevel }
                              : previous,
                          )
                        }
                      >
                        {levelOptions.map((option) => (
                          <option key={option} value={option}>
                            {option}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div style={{ ...fieldGroupStyle, flex: "1", minWidth: "130px" }}>
                      <label
                        htmlFor="edit-resource-subject"
                        className={labelClassName}
                        style={labelStyle}
                      >
                        Matière
                      </label>
                      <select
                        id="edit-resource-subject"
                        className={inputClassName}
                        style={inputStyle}
                        value={editForm.subject}
                        onChange={(event) =>
                          setEditForm((previous) =>
                            previous
                              ? { ...previous, subject: event.target.value as ResourceSubject }
                              : previous,
                          )
                        }
                      >
                        {subjectOptions.map((option) => (
                          <option key={option} value={option}>
                            {option}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div style={{ ...fieldGroupStyle, flex: "1", minWidth: "130px" }}>
                      <label
                        htmlFor="edit-resource-theme"
                        className={labelClassName}
                        style={labelStyle}
                      >
                        Thème
                      </label>
                      <select
                        id="edit-resource-theme"
                        className={inputClassName}
                        style={inputStyle}
                        value={editForm.theme}
                        onChange={(event) =>
                          setEditForm((previous) =>
                            previous
                              ? { ...previous, theme: event.target.value as ResourceTheme }
                              : previous,
                          )
                        }
                      >
                        {editForm.theme === "Fantasy" ? (
                          <option value="Fantasy" hidden>
                            {resourceThemeLabel("Fantasy")}
                          </option>
                        ) : null}
                        {themeOptions.map((option) => (
                          <option key={option} value={option}>
                            {resourceThemeLabel(option)}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div style={fieldGroupStyle}>
                    <label className={labelClassName} style={labelStyle}>
                      Fichier actuel
                    </label>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "10px",
                        flexWrap: "wrap",
                      }}
                    >
                      <span className="text-xs" style={{ color: "#64748b" }}>
                        {editForm.fileType === "pdf"
                          ? "📄 PDF"
                          : editForm.fileType === "image"
                            ? "🖼️ Image"
                            : "🗜️ Archive ZIP (pas d'aperçu)"}
                      </span>
                      {editForm.fileType !== "zip" ? (
                        <button
                          type="button"
                          className="rounded-xl text-xs font-semibold cursor-pointer transition-colors"
                          style={{
                            background: "rgba(99,198,168,0.14)",
                            color: "#2d9c7a",
                            padding: "8px 14px",
                          }}
                          onClick={() => {
                            const current = editableResources.find(
                              (resource) => resource.id === selectedEditResourceId,
                            );
                            if (current && current.fileType !== "zip") {
                              setPreviewTarget({
                                url: `/api/teacher/resources/${current.id}/preview`,
                                fileType: current.fileType === "pdf" ? "pdf" : "image",
                                title: current.title,
                              });
                            }
                          }}
                        >
                          👁️ Aperçu du fichier actuel
                        </button>
                      ) : null}
                    </div>
                  </div>

                  <div style={fieldGroupStyle}>
                    <label
                      htmlFor="edit-resource-upload"
                      className={labelClassName}
                      style={labelStyle}
                    >
                      Remplacer par un nouveau fichier (PDF ou image)
                    </label>
                    <input
                      key={editUploadInputKey}
                      id="edit-resource-upload"
                      type="file"
                      accept={ACCEPTED_FILE_TYPES}
                      style={{ display: "none" }}
                      onChange={(event) => applyEditUploadFile(event.target.files?.[0] ?? null)}
                    />
                    <label
                      htmlFor="edit-resource-upload"
                      className="rounded-xl cursor-pointer"
                      style={uploadDropZoneStyle("edit")}
                      onDragOver={(event) => {
                        event.preventDefault();
                        event.dataTransfer.dropEffect = "copy";
                        if (dragOverUploadZone !== "edit") {
                          setDragOverUploadZone("edit");
                        }
                      }}
                      onDragLeave={(event) => {
                        event.preventDefault();
                        if (dragOverUploadZone === "edit") {
                          setDragOverUploadZone(null);
                        }
                      }}
                      onDrop={(event) => {
                        event.preventDefault();
                        handleUploadZoneDrop("edit", event.dataTransfer.files?.[0] ?? null);
                      }}
                    >
                      <p className="text-sm font-semibold" style={{ color: "#6b4d91" }}>
                        Glisse ton fichier ici
                      </p>
                      <p className="text-xs" style={{ color: "#94a3b8", marginTop: "2px" }}>
                        ou clique pour choisir (PDF, PNG, JPG, WEBP, GIF)
                      </p>
                    </label>
                    {editUploadFile ? (
                      <div
                        className="rounded-xl"
                        style={{
                          position: "relative",
                          display: "flex",
                          alignItems: "center",
                          gap: "12px",
                          padding: "10px 44px 10px 12px",
                          background: "rgba(255,255,255,0.92)",
                          backdropFilter: "blur(8px)",
                          border: "1px solid rgba(134,98,175,0.25)",
                        }}
                      >
                        {editUploadFile.type.startsWith("image/") && editPreviewUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element -- apercu local (blob:), non optimisable par next/image
                          <img
                            src={editPreviewUrl}
                            alt={`Aperçu de ${editUploadFile.name}`}
                            style={{
                              width: "64px",
                              height: "64px",
                              objectFit: "cover",
                              borderRadius: "10px",
                              flexShrink: 0,
                            }}
                          />
                        ) : (
                          <span style={{ fontSize: "30px", flexShrink: 0 }} aria-hidden="true">
                            📄
                          </span>
                        )}
                        <div style={{ minWidth: 0 }}>
                          <p
                            className="text-sm font-semibold"
                            style={{
                              color: "#1c2857",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              whiteSpace: "nowrap",
                            }}
                          >
                            {editUploadFile.name}
                          </p>
                          <p className="text-xs" style={{ color: "#94a3b8" }}>
                            {Math.ceil(editUploadFile.size / 1024)} Ko
                          </p>
                          {editPreviewUrl ? (
                            <button
                              type="button"
                              className="rounded-xl text-xs font-semibold cursor-pointer transition-colors"
                              style={{
                                background: "rgba(99,198,168,0.14)",
                                color: "#2d9c7a",
                                padding: "6px 12px",
                                marginTop: "6px",
                                border: "none",
                              }}
                              onClick={() => openLocalFilePreview(editUploadFile, editPreviewUrl)}
                            >
                              👁️ Aperçu
                            </button>
                          ) : null}
                        </div>
                        <button
                          type="button"
                          aria-label="Retirer le nouveau fichier"
                          title="Retirer le fichier (conserve le fichier actuel)"
                          onClick={clearEditUploadFile}
                          style={{
                            position: "absolute",
                            top: "8px",
                            right: "8px",
                            width: "24px",
                            height: "24px",
                            borderRadius: "50%",
                            border: "none",
                            cursor: "pointer",
                            background: "rgba(192,57,43,0.12)",
                            color: "#c0392b",
                            fontWeight: 700,
                            lineHeight: 1,
                          }}
                        >
                          ✕
                        </button>
                      </div>
                    ) : (
                      <p className="text-xs" style={{ color: "#94a3b8" }}>
                        Laisse vide pour conserver le fichier actuel (stockage sécurisé).
                      </p>
                    )}
                  </div>

                  <label
                    className="text-sm cursor-pointer"
                    style={{ display: "flex", alignItems: "center", gap: "8px", color: "#1c2857" }}
                  >
                    <input
                      type="checkbox"
                      checked={editForm.isPublished}
                      disabled={
                        user?.role !== "admin" && user?.verified !== true && !editForm.isPublished
                      }
                      onChange={(event) =>
                        setEditForm((previous) =>
                          previous ? { ...previous, isPublished: event.target.checked } : previous,
                        )
                      }
                    />
                    Visible par tout le monde
                  </label>
                  <p className="text-xs" style={{ color: "#94a3b8", margin: 0 }}>
                    {user?.role === "parent"
                      ? "Le partage et le forum sont réservés aux enseignants vérifiés."
                      : user?.role !== "admin" && user?.verified !== true
                        ? "La bibliothèque Tout le monde est réservée aux enseignants vérifiés."
                        : "Bibliothèque de tous les enseignants. Sinon la ressource reste privée, ou limitée aux contacts et groupes choisis."}
                  </p>

                  <ResourceShareFields
                    resourceId={editForm.id}
                    lockedMessage={
                      user?.role === "parent"
                        ? "Le partage et le forum sont réservés aux enseignants vérifiés."
                        : user?.role !== "admin" && user?.verified !== true
                          ? "Les partages sont réservés aux comptes vérifiés."
                          : undefined
                    }
                    showVerifyLink={user?.role === "teacher" && user?.verified !== true}
                    value={editShares}
                    onChange={setEditShares}
                    onLoadedResourceId={setEditSharesResourceId}
                  />

                  <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                    <button
                      type="button"
                      className="rounded-xl text-sm font-bold text-white cursor-pointer transition-colors disabled:opacity-60"
                      style={{
                        background: "linear-gradient(135deg, #8662af, #6b4d91)",
                        padding: "10px 20px",
                      }}
                      disabled={isUpdating}
                      onClick={onUpdateResource}
                    >
                      {isUpdating ? "Enregistrement..." : "Enregistrer les modifications"}
                    </button>
                    <button
                      type="button"
                      className="rounded-xl text-sm font-semibold cursor-pointer transition-colors disabled:opacity-60"
                      style={{
                        background: "rgba(242,139,130,0.12)",
                        color: "#c0392b",
                        padding: "8px 16px",
                      }}
                      disabled={isDeleting}
                      onClick={onDeleteResource}
                    >
                      {isDeleting ? "Suppression..." : "Supprimer la ressource"}
                    </button>
                  </div>
                </>
              ) : null}
            </>
          )}
        </div>
      ) : null}

      {/* Modale d'aperçu (image ou PDF, ressource serveur ou fichier local) */}
      {previewTarget ? (
        <div
          role="presentation"
          onClick={() => setPreviewTarget(null)}
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(29,47,106,0.45)",
            backdropFilter: "blur(3px)",
            zIndex: 60,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "24px",
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Aperçu de ${previewTarget.title}`}
            onClick={(event) => event.stopPropagation()}
            className="rounded-[20px]"
            style={{
              background: "white",
              maxWidth: "860px",
              width: "100%",
              maxHeight: "90vh",
              display: "flex",
              flexDirection: "column",
              overflow: "hidden",
              boxShadow: "0 12px 48px rgba(29,47,106,0.25)",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "12px",
                padding: "14px 20px",
                borderBottom: "1px solid rgba(134,98,175,0.15)",
              }}
            >
              <div style={{ minWidth: 0 }}>
                <p
                  className="font-title font-bold text-sm"
                  style={{
                    color: "#1c2857",
                    margin: 0,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {previewTarget.title}
                </p>
                <p className="text-xs" style={{ color: "#94a3b8", margin: 0 }}>
                  Aperçu. Ne compte pas comme un téléchargement
                </p>
              </div>
              <button
                type="button"
                aria-label="Fermer l'aperçu"
                onClick={() => setPreviewTarget(null)}
                style={{
                  flexShrink: 0,
                  width: "32px",
                  height: "32px",
                  borderRadius: "50%",
                  border: "none",
                  cursor: "pointer",
                  background: "rgba(134,98,175,0.1)",
                  color: "#6b4d91",
                  fontWeight: 700,
                  fontSize: "15px",
                  lineHeight: 1,
                }}
              >
                ✕
              </button>
            </div>
            <div
              id="pdf-preview-container"
              style={{ overflowY: "auto", padding: "16px 20px", background: "#f8fafc" }}
            >
              {previewTarget.fileType === "image" ? (
                // eslint-disable-next-line @next/next/no-img-element -- URL API authentifiee ou blob local, non optimisable par next/image
                <img
                  src={previewTarget.url}
                  alt={`Aperçu de ${previewTarget.title}`}
                  style={{
                    maxWidth: "100%",
                    borderRadius: "10px",
                    display: "block",
                    margin: "0 auto",
                  }}
                />
              ) : (
                <PdfViewer downloadUrl={previewTarget.url} />
              )}
            </div>
          </div>
        </div>
      ) : null}
    </main>
  );
}
