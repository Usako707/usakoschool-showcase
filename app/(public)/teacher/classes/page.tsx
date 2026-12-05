"use client";

import Image from "next/image";
import { useCallback, useEffect, useMemo, useState } from "react";
import { avatarImagePath, avatarLabel } from "@/lib/avatar";
import { persistPageSizePreference, resolvePageSizePreference } from "@/lib/ui/pageSizePreference";

type AuthMode = "loading" | "guest" | "forbidden" | "auth";

type AuthUser = {
  id: string;
  email: string;
  role: "teacher" | "parent" | "admin";
};

type StudentProfile = {
  id: string;
  displayName: string;
  avatarCode: "usako" | "lumi";
  ageGroup: "5_6" | "8_9";
  grade: "MS" | "GS" | "CP" | "CE1" | "CE2" | null;
};

type ClassroomMember = {
  id: string;
  assignedAt: string;
  studentProfile: StudentProfile;
};

type TeacherClassroom = {
  id: string;
  name: string;
  description: string | null;
  createdAt: string;
  updatedAt: string;
  membersCount: number;
  members: ClassroomMember[];
};

type ClassroomDraft = {
  name: string;
  description: string;
};

type ClassPageTab = "create" | "manage" | "profiles";
const CLASS_PAGE_SIZE_OPTIONS = [4, 6, 8] as const;
const DEFAULT_CLASS_PAGE_SIZE = CLASS_PAGE_SIZE_OPTIONS[0];
const DESKTOP_CLASS_PAGE_SIZE = CLASS_PAGE_SIZE_OPTIONS[2];
const CLASS_PAGE_SIZE_STORAGE_KEY = "usakoschool.teacher.classes.pageSize";

function ageGroupLabel(ageGroup: StudentProfile["ageGroup"]) {
  return ageGroup === "5_6" ? "Maternelle" : "Élémentaire";
}

function emptyProfileEditor() {
  return {
    selectedProfileId: "",
    editName: "",
    editAgeGroup: "5_6" as StudentProfile["ageGroup"],
    editAvatarCode: "usako" as StudentProfile["avatarCode"],
  };
}

const inputClass =
  "w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm text-ink placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition-colors bg-white";

const selectClass =
  "rounded-xl border border-slate-200 px-3 py-2.5 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition-colors bg-white";

export default function TeacherClassesPage() {
  const [authMode, setAuthMode] = useState<AuthMode>("loading");
  const [user, setUser] = useState<AuthUser | null>(null);
  const [notice, setNotice] = useState("Vérification de la session...");
  const [actionNotice, setActionNotice] = useState("");

  const [classes, setClasses] = useState<TeacherClassroom[]>([]);
  const [profiles, setProfiles] = useState<StudentProfile[]>([]);
  const [draftByClassId, setDraftByClassId] = useState<Record<string, ClassroomDraft>>({});
  const [selectProfileByClassId, setSelectProfileByClassId] = useState<Record<string, string>>({});
  const [activeTab, setActiveTab] = useState<ClassPageTab>("create");
  const [managePage, setManagePage] = useState(1);
  const [managePageSize, setManagePageSize] = useState<number>(DEFAULT_CLASS_PAGE_SIZE);
  const [hasResolvedPageSizePreference, setHasResolvedPageSizePreference] = useState(false);

  const [createName, setCreateName] = useState("");
  const [createDescription, setCreateDescription] = useState("");
  const [createProfileName, setCreateProfileName] = useState("");
  const [createProfileAgeGroup, setCreateProfileAgeGroup] = useState<StudentProfile["ageGroup"]>("5_6");
  const [createProfileAvatarCode, setCreateProfileAvatarCode] = useState<StudentProfile["avatarCode"]>("usako");
  const [selectedProfileId, setSelectedProfileId] = useState("");
  const [editProfileName, setEditProfileName] = useState("");
  const [editProfileAgeGroup, setEditProfileAgeGroup] = useState<StudentProfile["ageGroup"]>("5_6");
  const [editProfileAvatarCode, setEditProfileAvatarCode] = useState<StudentProfile["avatarCode"]>("usako");

  const [isLoadingData, setIsLoadingData] = useState(false);
  const [isCreatingClass, setIsCreatingClass] = useState(false);
  const [isCreatingProfile, setIsCreatingProfile] = useState(false);
  const [isUpdatingProfile, setIsUpdatingProfile] = useState(false);
  const [isDeletingProfile, setIsDeletingProfile] = useState(false);
  const [editingClassId, setEditingClassId] = useState<string | null>(null);
  const [deletingClassId, setDeletingClassId] = useState<string | null>(null);
  const [addingMemberKey, setAddingMemberKey] = useState<string | null>(null);
  const [removingMemberKey, setRemovingMemberKey] = useState<string | null>(null);

  const hydrateClassDrafts = useCallback((nextClasses: TeacherClassroom[]) => {
    setDraftByClassId((previous) => {
      const next: Record<string, ClassroomDraft> = {};

      for (const classroom of nextClasses) {
        const previousDraft = previous[classroom.id];
        next[classroom.id] = previousDraft ?? {
          name: classroom.name,
          description: classroom.description ?? "",
        };
      }

      return next;
    });
  }, []);

  const selectProfileForEdit = useCallback((profileId: string, availableProfiles: StudentProfile[]) => {
    const profile = availableProfiles.find((item) => item.id === profileId);

    if (!profile) {
      const empty = emptyProfileEditor();
      setSelectedProfileId(empty.selectedProfileId);
      setEditProfileName(empty.editName);
      setEditProfileAgeGroup(empty.editAgeGroup);
      setEditProfileAvatarCode(empty.editAvatarCode);
      return;
    }

    setSelectedProfileId(profile.id);
    setEditProfileName(profile.displayName);
    setEditProfileAgeGroup(profile.ageGroup);
    setEditProfileAvatarCode(profile.avatarCode);
  }, []);

  const loadData = useCallback(async () => {
    setIsLoadingData(true);

    try {
      const [classesResponse, profilesResponse] = await Promise.all([
        fetch("/api/teacher/classes"),
        fetch("/api/students/profiles"),
      ]);

      const classesPayload = (await classesResponse.json()) as {
        classes?: TeacherClassroom[];
        error?: string;
      };
      const profilesPayload = (await profilesResponse.json()) as {
        profiles?: StudentProfile[];
        error?: string;
      };

      if (!classesResponse.ok) {
        setClasses([]);
        setNotice(classesPayload.error ?? "Impossible de charger les classes.");
        return;
      }

      if (!profilesResponse.ok) {
        setProfiles([]);
        setNotice(profilesPayload.error ?? "Impossible de charger les profils enfants.");
        return;
      }

      const nextClasses = classesPayload.classes ?? [];
      const nextProfiles = profilesPayload.profiles ?? [];

      setClasses(nextClasses);
      setProfiles(nextProfiles);
      hydrateClassDrafts(nextClasses);
      setNotice("Gestion des classes prête.");
    } catch {
      setClasses([]);
      setProfiles([]);
      setNotice("Erreur réseau pendant le chargement des classes.");
    } finally {
      setIsLoadingData(false);
    }
  }, [hydrateClassDrafts]);

  useEffect(() => {
    let isCancelled = false;

    async function loadContext() {
      try {
        const meResponse = await fetch("/api/auth/me");
        const mePayload = (await meResponse.json()) as { user: AuthUser | null };

        if (isCancelled) {
          return;
        }

        if (!mePayload.user) {
          setAuthMode("guest");
          setNotice("Connecte-toi pour gérer les classes.");
          return;
        }

        setUser(mePayload.user);

        setAuthMode("auth");
        await loadData();
      } catch {
        if (isCancelled) {
          return;
        }

        setAuthMode("guest");
        setNotice("Connexion indisponible. Réessaie après le login.");
      }
    }

    void loadContext();

    return () => {
      isCancelled = true;
    };
  }, [loadData]);

  useEffect(() => {
    setActionNotice("");
  }, [authMode]);

  useEffect(() => {
    if (profiles.length === 0) {
      selectProfileForEdit("", profiles);
      return;
    }

    if (!selectedProfileId || !profiles.some((profile) => profile.id === selectedProfileId)) {
      selectProfileForEdit(profiles[0].id, profiles);
    }
  }, [profiles, selectedProfileId, selectProfileForEdit]);

  const totalAssignedSlots = useMemo(
    () => classes.reduce((sum, classroom) => sum + classroom.membersCount, 0),
    [classes],
  );

  const uniqueAssignedProfiles = useMemo(() => {
    const assigned = new Set<string>();

    for (const classroom of classes) {
      for (const member of classroom.members) {
        assigned.add(member.studentProfile.id);
      }
    }

    return assigned.size;
  }, [classes]);

  const totalManagePages = useMemo(
    () => Math.max(1, Math.ceil(classes.length / managePageSize)),
    [classes.length, managePageSize],
  );

  const paginatedClasses = useMemo(() => {
    const start = (managePage - 1) * managePageSize;
    return classes.slice(start, start + managePageSize);
  }, [classes, managePage, managePageSize]);

  useEffect(() => {
    setManagePage(1);
  }, [managePageSize]);

  useEffect(() => {
    const preferredPageSize = resolvePageSizePreference(
      CLASS_PAGE_SIZE_STORAGE_KEY,
      CLASS_PAGE_SIZE_OPTIONS,
      DEFAULT_CLASS_PAGE_SIZE,
      DESKTOP_CLASS_PAGE_SIZE,
    );
    setManagePageSize(preferredPageSize);
    setHasResolvedPageSizePreference(true);
  }, []);

  useEffect(() => {
    if (!hasResolvedPageSizePreference) {
      return;
    }

    persistPageSizePreference(CLASS_PAGE_SIZE_STORAGE_KEY, managePageSize);
  }, [hasResolvedPageSizePreference, managePageSize]);

  useEffect(() => {
    setManagePage((previous) => Math.min(Math.max(previous, 1), totalManagePages));
  }, [totalManagePages]);

  async function createClassroom() {
    const name = createName.trim();

    if (name.length < 2) {
      setActionNotice("Le nom de la classe doit contenir au moins 2 caractères.");
      return;
    }

    try {
      setIsCreatingClass(true);
      setActionNotice("Création de la classe...");

      const response = await fetch("/api/teacher/classes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          description: createDescription.trim(),
        }),
      });

      const payload = (await response.json()) as { error?: string };

      if (!response.ok) {
        setActionNotice(payload.error ?? "Impossible de créer la classe.");
        return;
      }

      setCreateName("");
      setCreateDescription("");
      setActionNotice(`Classe "${name}" créée.`);
      await loadData();
    } catch {
      setActionNotice("Erreur réseau pendant la création de classe.");
    } finally {
      setIsCreatingClass(false);
    }
  }

  async function saveClassroom(classId: string) {
    const draft = draftByClassId[classId];

    if (!draft) {
      return;
    }

    const name = draft.name.trim();

    if (name.length < 2) {
      setActionNotice("Le nom de classe doit contenir au moins 2 caractères.");
      return;
    }

    try {
      setEditingClassId(classId);
      setActionNotice("Enregistrement de la classe...");

      const response = await fetch(`/api/teacher/classes/${classId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          description: draft.description.trim(),
        }),
      });

      const payload = (await response.json()) as {
        classroom?: {
          id: string;
          name: string;
          description: string | null;
        };
        error?: string;
      };

      if (!response.ok || !payload.classroom) {
        setActionNotice(payload.error ?? "Impossible de modifier la classe.");
        return;
      }

      setClasses((previous) =>
        previous.map((classroom) =>
          classroom.id === classId
            ? {
                ...classroom,
                name: payload.classroom?.name ?? classroom.name,
                description: payload.classroom?.description ?? classroom.description,
              }
            : classroom,
        ),
      );
      setActionNotice(`Classe "${payload.classroom.name}" mise à jour.`);
    } catch {
      setActionNotice("Erreur réseau pendant la modification de classe.");
    } finally {
      setEditingClassId(null);
    }
  }

  async function deleteClassroom(classId: string, className: string) {
    const confirmed = window.confirm(`Supprimer la classe "${className}" ?`);

    if (!confirmed) {
      return;
    }

    try {
      setDeletingClassId(classId);
      setActionNotice("Suppression de la classe...");

      const response = await fetch(`/api/teacher/classes/${classId}`, {
        method: "DELETE",
      });

      const payload = (await response.json()) as { error?: string };

      if (!response.ok) {
        setActionNotice(payload.error ?? "Impossible de supprimer cette classe.");
        return;
      }

      setClasses((previous) => previous.filter((classroom) => classroom.id !== classId));
      setDraftByClassId((previous) => {
        const next = { ...previous };
        delete next[classId];
        return next;
      });
      setActionNotice(`Classe "${className}" supprimée.`);
    } catch {
      setActionNotice("Erreur réseau pendant la suppression de classe.");
    } finally {
      setDeletingClassId(null);
    }
  }

  async function createProfile() {
    const name = createProfileName.trim();

    if (!name) {
      setActionNotice("Entre un prénom pour créer un profil enfant.");
      return;
    }

    try {
      setIsCreatingProfile(true);
      setActionNotice("Création du profil...");

      const response = await fetch("/api/students/profiles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: name,
          ageGroup: createProfileAgeGroup,
          avatarCode: createProfileAvatarCode,
        }),
      });

      const payload = (await response.json()) as {
        profile?: StudentProfile;
        error?: string;
      };

      if (!response.ok || !payload.profile) {
        setActionNotice(payload.error ?? "Impossible de créer le profil.");
        return;
      }

      setCreateProfileName("");
      setActionNotice(`Profil ${payload.profile.displayName} créé.`);
      await loadData();
      selectProfileForEdit(payload.profile.id, [payload.profile]);
    } catch {
      setActionNotice("Erreur réseau pendant la création du profil.");
    } finally {
      setIsCreatingProfile(false);
    }
  }

  async function updateProfile() {
    if (!selectedProfileId) {
      setActionNotice("Choisis un profil à modifier.");
      return;
    }

    const trimmedName = editProfileName.trim();
    if (!trimmedName) {
      setActionNotice("Le prénom du profil ne peut pas être vide.");
      return;
    }

    try {
      setIsUpdatingProfile(true);
      setActionNotice("Mise à jour du profil...");

      const response = await fetch(`/api/students/profiles/${selectedProfileId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: trimmedName,
          ageGroup: editProfileAgeGroup,
          avatarCode: editProfileAvatarCode,
        }),
      });

      const payload = (await response.json()) as {
        profile?: StudentProfile;
        error?: string;
      };

      if (!response.ok || !payload.profile) {
        setActionNotice(payload.error ?? "Impossible de modifier le profil.");
        return;
      }

      setActionNotice(`Profil ${payload.profile.displayName} mis à jour.`);
      await loadData();
      selectProfileForEdit(payload.profile.id, [payload.profile]);
    } catch {
      setActionNotice("Erreur réseau pendant la mise à jour du profil.");
    } finally {
      setIsUpdatingProfile(false);
    }
  }

  async function deleteProfile() {
    if (!selectedProfileId) {
      setActionNotice("Choisis un profil à supprimer.");
      return;
    }

    const selectedProfile = profiles.find((profile) => profile.id === selectedProfileId);
    if (!selectedProfile) {
      setActionNotice("Profil introuvable.");
      return;
    }

    const confirmed = window.confirm(
      `Supprimer le profil ${selectedProfile.displayName} ? Cette action efface aussi ses sessions.`,
    );
    if (!confirmed) {
      return;
    }

    try {
      setIsDeletingProfile(true);
      setActionNotice("Suppression du profil...");

      const response = await fetch(`/api/students/profiles/${selectedProfileId}`, {
        method: "DELETE",
      });

      const payload = (await response.json()) as { error?: string };

      if (!response.ok) {
        setActionNotice(payload.error ?? "Impossible de supprimer le profil.");
        return;
      }

      const deletedName = selectedProfile.displayName;
      await loadData();
      setActionNotice(`Profil ${deletedName} supprimé.`);
    } catch {
      setActionNotice("Erreur réseau pendant la suppression du profil.");
    } finally {
      setIsDeletingProfile(false);
    }
  }

  async function addMember(classId: string, studentProfileId: string) {
    if (!studentProfileId) {
      setActionNotice("Choisis un profil enfant à ajouter.");
      return;
    }

    try {
      const busyKey = `${classId}:${studentProfileId}`;
      setAddingMemberKey(busyKey);
      setActionNotice("Ajout du profil à la classe...");

      const response = await fetch(`/api/teacher/classes/${classId}/members`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studentProfileId,
        }),
      });

      const payload = (await response.json()) as {
        member?: ClassroomMember;
        membersCount?: number;
        error?: string;
      };

      if (!response.ok || !payload.member) {
        setActionNotice(payload.error ?? "Impossible d'ajouter le profil à la classe.");
        return;
      }

      setClasses((previous) =>
        previous.map((classroom) => {
          if (classroom.id !== classId) {
            return classroom;
          }

          return {
            ...classroom,
            members: [...classroom.members, payload.member as ClassroomMember].sort((a, b) =>
              a.studentProfile.displayName.localeCompare(b.studentProfile.displayName, "fr"),
            ),
            membersCount: payload.membersCount ?? classroom.membersCount + 1,
          };
        }),
      );
      setActionNotice(`${payload.member.studentProfile.displayName} ajouté à la classe.`);
    } catch {
      setActionNotice("Erreur réseau pendant l'ajout du profil.");
    } finally {
      setAddingMemberKey(null);
    }
  }

  async function removeMember(classId: string, profileId: string, displayName: string) {
    try {
      const busyKey = `${classId}:${profileId}`;
      setRemovingMemberKey(busyKey);
      setActionNotice("Retrait du profil de la classe...");

      const response = await fetch(`/api/teacher/classes/${classId}/members/${profileId}`, {
        method: "DELETE",
      });

      const payload = (await response.json()) as { membersCount?: number; error?: string };

      if (!response.ok) {
        setActionNotice(payload.error ?? "Impossible de retirer ce profil.");
        return;
      }

      setClasses((previous) =>
        previous.map((classroom) => {
          if (classroom.id !== classId) {
            return classroom;
          }

          const nextMembers = classroom.members.filter((member) => member.studentProfile.id !== profileId);

          return {
            ...classroom,
            members: nextMembers,
            membersCount: payload.membersCount ?? nextMembers.length,
          };
        }),
      );
      setActionNotice(`${displayName} retiré de la classe.`);
    } catch {
      setActionNotice("Erreur réseau pendant le retrait du profil.");
    } finally {
      setRemovingMemberKey(null);
    }
  }

  // ── Shared shell for non-auth states ──────────────────────────────────────
  if (authMode === "loading" || authMode === "guest" || authMode === "forbidden") {
    return (
      <main className="w-full max-w-screen-2xl mx-auto px-4 py-8">
        <div className="teacher-chrome">
          <h1 className="font-title text-2xl font-bold" style={{ color: "#1c2857" }}>
            Classes et groupes
          </h1>
          <p className="text-sm mt-2" style={{ color: "#64748b" }}>{notice}</p>
        </div>
      </main>
    );
  }

  // ── Metric card helper ─────────────────────────────────────────────────────
  const metrics = [
    { label: "Classes", value: classes.length },
    { label: "Profils", value: profiles.length },
    { label: "Affectations", value: totalAssignedSlots },
    { label: "Élèves assignés", value: uniqueAssignedProfiles },
  ];

  const TABS: { id: ClassPageTab; label: string }[] = [
    { id: "create", label: "Créer une classe" },
    { id: "manage", label: "Gérer les classes" },
    { id: "profiles", label: "Profils enfants" },
  ];

  return (
    <main
      className="w-full max-w-screen-2xl mx-auto px-4 py-8"
      style={{ display: "flex", flexDirection: "column", gap: "20px" }}
    >
      <div className="teacher-chrome">
        {/* ── Header ── */}
        <div>
          <h1 className="font-title text-2xl font-bold" style={{ color: "#1c2857" }}>
            Classes et groupes
          </h1>
          <p className="text-sm" style={{ color: "#64748b", marginTop: "4px" }}>
            Crée des classes, ajoute les profils enfants et prépare ton organisation pédagogique.
          </p>
        </div>

        {/* ── Metrics ── */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: "12px" }}>
          {metrics.map((m) => (
            <div
              key={m.label}
              className="rounded-[16px]"
              style={{
                background: "rgba(255,255,255,0.92)", backdropFilter: "blur(8px)",
                border: "1px solid rgba(255,255,255,0.8)",
                boxShadow: "0 2px 12px rgba(29,47,106,0.08)",
                padding: "20px 16px",
                display: "flex",
                flexDirection: "column",
                gap: "4px",
              }}
            >
              <span className="text-xs font-semibold uppercase tracking-wide" style={{ color: "#8662af" }}>
                {m.label}
              </span>
              <span className="font-title text-2xl font-bold" style={{ color: "#1c2857" }}>
                {m.value}
              </span>
            </div>
          ))}
        </div>

        {/* ── Tab bar ── */}
        <div className="teacher-tabs" role="tablist" aria-label="Navigation classes">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              onClick={() => setActiveTab(tab.id)}
              className="flex-1 rounded-[10px] text-sm font-semibold transition-all cursor-pointer"
              style={
                activeTab === tab.id
                  ? { background: "#8662af", color: "#fff", boxShadow: "0 2px 8px rgba(134,98,175,0.3)", padding: "10px 16px" }
                  : { color: "#64748b", padding: "10px 16px" }
              }
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* ── Action notice ── */}
        {actionNotice && (
          <p className="text-sm font-medium rounded-xl"
            style={{ background: "rgba(255,255,255,0.72)", color: "#6b4d91", padding: "10px 16px" }}>
            {actionNotice}
          </p>
        )}
      </div>

        {/* ══════════════════════════════════════════════════════════════════
            Tab: Créer une classe
        ══════════════════════════════════════════════════════════════════ */}
        {activeTab === "create" && (
          <div
            className="rounded-[16px]"
            style={{
              background: "rgba(255,255,255,0.92)", backdropFilter: "blur(8px)",
              border: "1px solid rgba(255,255,255,0.8)",
              boxShadow: "0 2px 12px rgba(29,47,106,0.08)",
              padding: "24px",
              display: "flex",
              flexDirection: "column",
              gap: "16px",
            }}
          >
            <h2 className="font-title font-bold text-lg" style={{ color: "#1c2857" }}>
              Nouvelle classe
            </h2>
            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              <label htmlFor="class-name" className="text-sm font-semibold" style={{ color: "#1c2857" }}>
                Nom de la classe
              </label>
              <input
                id="class-name"
                className={inputClass}
                value={createName}
                onChange={(e) => setCreateName(e.target.value)}
                placeholder="Ex : CP, Groupe Lune"
                maxLength={120}
              />
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              <label htmlFor="class-description" className="text-sm font-semibold" style={{ color: "#1c2857" }}>
                Description <span className="font-normal" style={{ color: "#94a3b8" }}>(optionnel)</span>
              </label>
              <input
                id="class-description"
                className={inputClass}
                value={createDescription}
                onChange={(e) => setCreateDescription(e.target.value)}
                placeholder="Ex : Groupe de calcul mental"
                maxLength={255}
              />
            </div>
            <div style={{ display: "flex", gap: "12px", paddingTop: "4px" }}>
              <button
                type="button"
                onClick={() => { void createClassroom(); }}
                disabled={isCreatingClass || authMode !== "auth"}
                className="rounded-xl text-sm font-bold text-white transition-colors disabled:opacity-60 cursor-pointer"
                style={{ background: "linear-gradient(135deg, #8662af, #6b4d91)", padding: "10px 20px" }}
              >
                {isCreatingClass ? "Création..." : "Créer la classe"}
              </button>
              <button
                type="button"
                onClick={() => { void loadData(); }}
                disabled={isLoadingData}
                className="rounded-xl text-sm font-semibold transition-colors disabled:opacity-60 cursor-pointer"
                style={{ background: "rgba(134,98,175,0.1)", color: "#6b4d91", padding: "10px 20px" }}
              >
                Actualiser
              </button>
            </div>
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════════
            Tab: Gérer les classes
        ══════════════════════════════════════════════════════════════════ */}
        {activeTab === "manage" && (
          isLoadingData ? (
            <p className="frost-message">Chargement des classes...</p>
          ) : classes.length === 0 ? (
            <div
              className="rounded-[16px] text-center"
              style={{ background: "rgba(255,255,255,0.92)", backdropFilter: "blur(8px)", border: "1px solid rgba(255,255,255,0.8)", padding: "32px 24px" }}
            >
              <p className="text-sm" style={{ color: "#64748b" }}>
                Aucune classe pour le moment. Crée ta première classe dans l&apos;onglet précédent.
              </p>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: "16px" }}>
                {paginatedClasses.map((classroom) => {
                  const draft = draftByClassId[classroom.id] ?? {
                    name: classroom.name,
                    description: classroom.description ?? "",
                  };
                  const availableProfiles = profiles.filter(
                    (profile) => !classroom.members.some((member) => member.studentProfile.id === profile.id),
                  );
                  const localSelectedProfileId =
                    selectProfileByClassId[classroom.id] &&
                    availableProfiles.some((p) => p.id === selectProfileByClassId[classroom.id])
                      ? selectProfileByClassId[classroom.id]
                      : (availableProfiles[0]?.id ?? "");

                  return (
                    <div
                      key={classroom.id}
                      className="rounded-[16px]"
                      style={{
                        background: "rgba(255,255,255,0.92)", backdropFilter: "blur(8px)",
                        border: "1px solid rgba(255,255,255,0.8)",
                        boxShadow: "0 2px 12px rgba(29,47,106,0.08)",
                        padding: "20px",
                        display: "flex",
                        flexDirection: "column",
                        gap: "16px",
                      }}
                    >
                      {/* Class name & count */}
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                        <h2 className="font-title font-bold" style={{ color: "#1c2857" }}>
                          {classroom.name}
                        </h2>
                        <span
                          className="text-xs font-semibold rounded-full"
                          style={{ background: "rgba(134,98,175,0.1)", color: "#6b4d91", padding: "4px 10px" }}
                        >
                          {classroom.membersCount} élève(s)
                        </span>
                      </div>

                      {/* Edit fields */}
                      <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                        <input
                          id={`class-name-${classroom.id}`}
                          className={inputClass}
                          value={draft.name}
                          onChange={(e) =>
                            setDraftByClassId((prev) => ({
                              ...prev,
                              [classroom.id]: { ...(prev[classroom.id] ?? draft), name: e.target.value },
                            }))
                          }
                          maxLength={120}
                          placeholder="Nom de la classe"
                        />
                        <input
                          id={`class-description-${classroom.id}`}
                          className={inputClass}
                          value={draft.description}
                          onChange={(e) =>
                            setDraftByClassId((prev) => ({
                              ...prev,
                              [classroom.id]: { ...(prev[classroom.id] ?? draft), description: e.target.value },
                            }))
                          }
                          maxLength={255}
                          placeholder="Description (optionnel)"
                        />
                        <div style={{ display: "flex", gap: "8px", paddingTop: "4px" }}>
                          <button
                            type="button"
                            onClick={() => { void saveClassroom(classroom.id); }}
                            disabled={editingClassId === classroom.id || deletingClassId === classroom.id}
                            className="rounded-xl text-sm font-bold text-white transition-colors disabled:opacity-60 cursor-pointer"
                            style={{ background: "linear-gradient(135deg, #8662af, #6b4d91)", padding: "8px 16px" }}
                          >
                            {editingClassId === classroom.id ? "Enregistrement..." : "Enregistrer"}
                          </button>
                          <button
                            type="button"
                            onClick={() => { void deleteClassroom(classroom.id, classroom.name); }}
                            disabled={deletingClassId === classroom.id || editingClassId === classroom.id}
                            className="rounded-xl text-sm font-semibold transition-colors disabled:opacity-60 cursor-pointer"
                            style={{ background: "rgba(242,139,130,0.12)", color: "#c0392b", padding: "8px 16px" }}
                          >
                            {deletingClassId === classroom.id ? "Suppression..." : "Supprimer"}
                          </button>
                        </div>
                      </div>

                      {/* Members list */}
                      <div style={{ borderTop: "1px solid rgba(134,98,175,0.12)", paddingTop: "12px" }}>
                        <h3 className="text-xs font-semibold uppercase tracking-wide" style={{ color: "#8662af", marginBottom: "8px" }}>
                          Élèves
                        </h3>
                        {classroom.members.length === 0 ? (
                          <p className="text-xs" style={{ color: "#94a3b8" }}>Aucun élève dans cette classe.</p>
                        ) : (
                          <ul style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                            {classroom.members.map((member) => {
                              const removeKey = `${classroom.id}:${member.studentProfile.id}`;
                              return (
                                <li key={member.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
                                  <span className="text-sm font-medium" style={{ color: "#1c2857" }}>
                                    {member.studentProfile.displayName}
                                    <span className="font-normal" style={{ color: "#94a3b8", marginLeft: "4px" }}>
                                      ({ageGroupLabel(member.studentProfile.ageGroup)})
                                    </span>
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      void removeMember(classroom.id, member.studentProfile.id, member.studentProfile.displayName);
                                    }}
                                    disabled={removingMemberKey === removeKey}
                                    className="text-xs rounded-lg transition-colors disabled:opacity-60 cursor-pointer"
                                    style={{ background: "rgba(242,139,130,0.12)", color: "#c0392b", padding: "4px 10px" }}
                                  >
                                    Retirer
                                  </button>
                                </li>
                              );
                            })}
                          </ul>
                        )}
                      </div>

                      {/* Add member */}
                      <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                        <select
                          id={`add-member-${classroom.id}`}
                          className={selectClass}
                          style={{ flex: 1 }}
                          value={localSelectedProfileId}
                          onChange={(e) =>
                            setSelectProfileByClassId((prev) => ({ ...prev, [classroom.id]: e.target.value }))
                          }
                          disabled={availableProfiles.length === 0}
                        >
                          {availableProfiles.length === 0 ? (
                            <option value="">Tous les profils sont déjà dans cette classe</option>
                          ) : (
                            availableProfiles.map((profile) => (
                              <option key={profile.id} value={profile.id}>
                                {profile.displayName} ({ageGroupLabel(profile.ageGroup)})
                              </option>
                            ))
                          )}
                        </select>
                        <button
                          type="button"
                          onClick={() => { void addMember(classroom.id, localSelectedProfileId); }}
                          disabled={
                            availableProfiles.length === 0 ||
                            !localSelectedProfileId ||
                            addingMemberKey === `${classroom.id}:${localSelectedProfileId}`
                          }
                          className="rounded-xl text-sm font-bold transition-colors disabled:opacity-60 cursor-pointer whitespace-nowrap"
                          style={{ background: "#f7c948", color: "#1c2857", padding: "10px 16px" }}
                        >
                          + Ajouter
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Pagination */}
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "16px", paddingTop: "8px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <label htmlFor="classes-page-size" className="text-xs font-semibold" style={{ color: "#64748b" }}>
                    Par page
                  </label>
                  <select
                    id="classes-page-size"
                    className={selectClass}
                    value={managePageSize}
                    onChange={(e) => setManagePageSize(Number(e.target.value))}
                  >
                    {CLASS_PAGE_SIZE_OPTIONS.map((size) => (
                      <option key={size} value={size}>{size}</option>
                    ))}
                  </select>
                </div>
                <p className="text-sm" style={{ color: "#64748b" }}>
                  Page {managePage}/{totalManagePages} · {classes.length} classe(s)
                </p>
                <div style={{ display: "flex", gap: "8px" }}>
                  <button
                    type="button"
                    onClick={() => setManagePage((p) => Math.max(1, p - 1))}
                    disabled={managePage <= 1}
                    className="rounded-xl text-sm font-semibold transition-colors disabled:opacity-40 cursor-pointer"
                    style={{ background: "rgba(134,98,175,0.1)", color: "#6b4d91", padding: "8px 16px" }}
                  >
                    ← Précédente
                  </button>
                  <button
                    type="button"
                    onClick={() => setManagePage((p) => Math.min(totalManagePages, p + 1))}
                    disabled={managePage >= totalManagePages}
                    className="rounded-xl text-sm font-semibold transition-colors disabled:opacity-40 cursor-pointer"
                    style={{ background: "rgba(134,98,175,0.1)", color: "#6b4d91", padding: "8px 16px" }}
                  >
                    Suivante →
                  </button>
                </div>
              </div>
            </div>
          )
        )}

        {/* ══════════════════════════════════════════════════════════════════
            Tab: Profils enfants
        ══════════════════════════════════════════════════════════════════ */}
        {activeTab === "profiles" && (
          isLoadingData ? (
            <p className="frost-message">Chargement des profils...</p>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>

              {/* Create profile */}
              <div
                className="rounded-[16px]"
                style={{
                  background: "rgba(255,255,255,0.92)", backdropFilter: "blur(8px)",
                  border: "1px solid rgba(255,255,255,0.8)",
                  boxShadow: "0 2px 12px rgba(29,47,106,0.08)",
                  padding: "24px",
                  display: "flex",
                  flexDirection: "column",
                  gap: "16px",
                }}
              >
                <h2 className="font-title font-bold text-lg" style={{ color: "#1c2857" }}>
                  Créer un profil enfant
                </h2>
                <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                  <label htmlFor="create-profile-name" className="text-sm font-semibold" style={{ color: "#1c2857" }}>
                    Prénom
                  </label>
                  <input
                    id="create-profile-name"
                    className={inputClass}
                    value={createProfileName}
                    onChange={(e) => setCreateProfileName(e.target.value)}
                    placeholder="Ex : Lina"
                    maxLength={80}
                  />
                </div>
                <div style={{ display: "flex", gap: "12px" }}>
                  <div style={{ display: "flex", flexDirection: "column", gap: "6px", flex: 1 }}>
                    <label htmlFor="create-profile-avatar" className="text-sm font-semibold" style={{ color: "#1c2857" }}>
                      Avatar
                    </label>
                    <select
                      id="create-profile-avatar"
                      className={selectClass}
                      style={{ width: "100%" }}
                      value={createProfileAvatarCode}
                      onChange={(e) => setCreateProfileAvatarCode(e.target.value as StudentProfile["avatarCode"])}
                    >
                      <option value="usako">Usako</option>
                      <option value="lumi">Lumi</option>
                    </select>
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: "6px", flex: 1 }}>
                    <label htmlFor="create-profile-level" className="text-sm font-semibold" style={{ color: "#1c2857" }}>
                      Niveau
                    </label>
                    <select
                      id="create-profile-level"
                      className={selectClass}
                      style={{ width: "100%" }}
                      value={createProfileAgeGroup}
                      onChange={(e) => setCreateProfileAgeGroup(e.target.value as StudentProfile["ageGroup"])}
                    >
                      <option value="5_6">Maternelle</option>
                      <option value="8_9">Élémentaire</option>
                    </select>
                  </div>
                </div>
                <div>
                  <button
                    type="button"
                    onClick={() => { void createProfile(); }}
                    disabled={isCreatingProfile}
                    className="rounded-xl text-sm font-bold text-white transition-colors disabled:opacity-60 cursor-pointer"
                    style={{ background: "linear-gradient(135deg, #8662af, #6b4d91)", padding: "10px 20px" }}
                  >
                    {isCreatingProfile ? "Création..." : "Créer le profil"}
                  </button>
                </div>
              </div>

              {/* Edit profile */}
              <div
                className="rounded-[16px]"
                style={{
                  background: "rgba(255,255,255,0.92)", backdropFilter: "blur(8px)",
                  border: "1px solid rgba(255,255,255,0.8)",
                  boxShadow: "0 2px 12px rgba(29,47,106,0.08)",
                  padding: "24px",
                  display: "flex",
                  flexDirection: "column",
                  gap: "16px",
                }}
              >
                <h2 className="font-title font-bold text-lg" style={{ color: "#1c2857" }}>
                  Modifier un profil
                </h2>
                <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                  <label htmlFor="selected-profile" className="text-sm font-semibold" style={{ color: "#1c2857" }}>
                    Profil à modifier
                  </label>
                  <select
                    id="selected-profile"
                    className={selectClass}
                    style={{ width: "100%" }}
                    value={selectedProfileId}
                    onChange={(e) => selectProfileForEdit(e.target.value, profiles)}
                  >
                    {profiles.length === 0 ? (
                      <option value="">Aucun profil</option>
                    ) : (
                      profiles.map((profile) => (
                        <option key={profile.id} value={profile.id}>
                          {profile.displayName} ({ageGroupLabel(profile.ageGroup)})
                        </option>
                      ))
                    )}
                  </select>
                </div>
                <div style={{ display: "flex", gap: "12px" }}>
                  <div style={{ display: "flex", flexDirection: "column", gap: "6px", flex: 1 }}>
                    <label htmlFor="edit-profile-name" className="text-sm font-semibold" style={{ color: "#1c2857" }}>
                      Prénom
                    </label>
                    <input
                      id="edit-profile-name"
                      className={inputClass}
                      value={editProfileName}
                      onChange={(e) => setEditProfileName(e.target.value)}
                      placeholder="Nouveau prénom"
                      maxLength={80}
                      disabled={!selectedProfileId}
                    />
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                    <label htmlFor="edit-profile-avatar" className="text-sm font-semibold" style={{ color: "#1c2857" }}>
                      Avatar
                    </label>
                    <select
                      id="edit-profile-avatar"
                      className={selectClass}
                      value={editProfileAvatarCode}
                      onChange={(e) => setEditProfileAvatarCode(e.target.value as StudentProfile["avatarCode"])}
                      disabled={!selectedProfileId}
                    >
                      <option value="usako">Usako</option>
                      <option value="lumi">Lumi</option>
                    </select>
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                    <label htmlFor="edit-profile-level" className="text-sm font-semibold" style={{ color: "#1c2857" }}>
                      Niveau
                    </label>
                    <select
                      id="edit-profile-level"
                      className={selectClass}
                      value={editProfileAgeGroup}
                      onChange={(e) => setEditProfileAgeGroup(e.target.value as StudentProfile["ageGroup"])}
                      disabled={!selectedProfileId}
                    >
                      <option value="5_6">Maternelle</option>
                      <option value="8_9">Élémentaire</option>
                    </select>
                  </div>
                </div>
                <div style={{ display: "flex", gap: "12px", paddingTop: "4px" }}>
                  <button
                    type="button"
                    onClick={() => { void updateProfile(); }}
                    disabled={!selectedProfileId || isUpdatingProfile}
                    className="rounded-xl text-sm font-bold text-white transition-colors disabled:opacity-60 cursor-pointer"
                    style={{ background: "linear-gradient(135deg, #8662af, #6b4d91)", padding: "10px 20px" }}
                  >
                    {isUpdatingProfile ? "Enregistrement..." : "Enregistrer"}
                  </button>
                  <button
                    type="button"
                    onClick={() => { void deleteProfile(); }}
                    disabled={!selectedProfileId || isDeletingProfile}
                    className="rounded-xl text-sm font-semibold transition-colors disabled:opacity-60 cursor-pointer"
                    style={{ background: "rgba(242,139,130,0.12)", color: "#c0392b", padding: "10px 20px" }}
                  >
                    {isDeletingProfile ? "Suppression..." : "Supprimer"}
                  </button>
                </div>
              </div>

              {/* Profile cards grid */}
              {profiles.length === 0 ? (
                <p className="frost-message">Aucun profil enfant pour le moment.</p>
              ) : (
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "12px" }}>
                  {profiles.map((profile) => (
                    <div
                      key={profile.id}
                      className="rounded-[16px] text-center"
                      style={{
                        background: "rgba(255,255,255,0.92)", backdropFilter: "blur(8px)",
                        border: "1px solid rgba(255,255,255,0.8)",
                        boxShadow: "0 2px 8px rgba(29,47,106,0.07)",
                        padding: "20px 16px",
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        gap: "8px",
                      }}
                    >
                      <Image
                        src={avatarImagePath(profile.avatarCode)}
                        alt={avatarLabel(profile.avatarCode)}
                        width={48}
                        height={48}
                        style={{ borderRadius: "50%", objectFit: "cover" }}
                      />
                      <p className="font-title font-bold text-sm" style={{ color: "#1c2857" }}>
                        {profile.displayName}
                      </p>
                      <p className="text-xs" style={{ color: "#64748b" }}>
                        {ageGroupLabel(profile.ageGroup)}
                        {profile.grade ? ` · ${profile.grade}` : ""}
                      </p>
                      <p className="text-xs" style={{ color: "#64748b" }}>
                        {avatarLabel(profile.avatarCode)}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )
        )}
    </main>
  );
}
