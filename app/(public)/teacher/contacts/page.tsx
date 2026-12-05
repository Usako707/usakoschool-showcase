"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type AuthMode = "loading" | "guest" | "forbidden" | "auth";

type DirectoryUser = {
  id: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  verified?: boolean;
};

type ContactEntry = {
  createdAt: string;
  user: DirectoryUser;
};

type OutgoingRequest = {
  id: string;
  status: string;
  createdAt: string;
  user: DirectoryUser;
};

type ContactGroup = {
  id: string;
  name: string;
  members: Array<{ createdAt: string; user: DirectoryUser }>;
};

type TrustEntry = {
  id: string;
  status: "trusted" | "blocked";
  user: DirectoryUser;
};

function personLabel(user: DirectoryUser) {
  const name = [user.firstName, user.lastName].filter(Boolean).join(" ").trim();
  return name ? `${name} (${user.email})` : user.email;
}

const sectionCardStyle: React.CSSProperties = {
  background: "rgba(255,255,255,0.92)",
  border: "1px solid rgba(255,255,255,0.8)",
  boxShadow: "0 2px 12px rgba(29,47,106,0.08)",
  borderRadius: "16px",
  padding: "24px",
  display: "flex",
  flexDirection: "column",
  gap: "14px",
};

const inputClassName =
  "w-full rounded-xl border border-slate-200 px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 transition-colors bg-white";

export default function TeacherContactsPage() {
  const [authMode, setAuthMode] = useState<AuthMode>("loading");
  const [notice, setNotice] = useState("Vérification de la session...");
  const [email, setEmail] = useState("");
  const [groupName, setGroupName] = useState("");
  const [contacts, setContacts] = useState<ContactEntry[]>([]);
  const [outgoing, setOutgoing] = useState<OutgoingRequest[]>([]);
  const [groups, setGroups] = useState<ContactGroup[]>([]);
  const [trusted, setTrusted] = useState<TrustEntry[]>([]);
  const [blocked, setBlocked] = useState<TrustEntry[]>([]);
  const [verified, setVerified] = useState<boolean | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [isCreatingGroup, setIsCreatingGroup] = useState(false);

  async function loadDirectory() {
    try {
      const [contactsResponse, groupsResponse, trustResponse] = await Promise.all([
        fetch("/api/teacher/contacts"),
        fetch("/api/teacher/contact-groups"),
        fetch("/api/teacher/trusted-senders"),
      ]);
      const contactsPayload = (await contactsResponse.json()) as {
        contacts?: ContactEntry[];
        outgoingRequests?: OutgoingRequest[];
        error?: string;
      };
      const groupsPayload = (await groupsResponse.json()) as {
        groups?: ContactGroup[];
        error?: string;
      };
      const trustPayload = (await trustResponse.json()) as {
        trusted?: TrustEntry[];
        blocked?: TrustEntry[];
        error?: string;
      };

      if (!contactsResponse.ok || !groupsResponse.ok || !trustResponse.ok) {
        setNotice(
          contactsPayload.error ??
            groupsPayload.error ??
            trustPayload.error ??
            "Impossible de charger les contacts.",
        );
        return false;
      }

      setContacts(contactsPayload.contacts ?? []);
      setOutgoing(contactsPayload.outgoingRequests ?? []);
      setGroups(groupsPayload.groups ?? []);
      setTrusted(trustPayload.trusted ?? []);
      setBlocked(trustPayload.blocked ?? []);
      return true;
    } catch {
      setNotice("Erreur réseau pendant le chargement des contacts.");
      return false;
    }
  }

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const meResponse = await fetch("/api/auth/me");
        const mePayload = (await meResponse.json()) as {
          user: { role: "teacher" | "parent" | "admin"; verified?: boolean } | null;
        };

        if (cancelled) {
          return;
        }

        if (!mePayload.user) {
          setAuthMode("guest");
          setNotice("Connecte-toi pour gérer tes contacts.");
          return;
        }

        if (mePayload.user.role === "parent") {
          setAuthMode("forbidden");
          setNotice("Accès réservé aux comptes enseignant et admin.");
          return;
        }

        setAuthMode("auth");
        setVerified(mePayload.user.role === "admin" || mePayload.user.verified === true);
        const ready = await loadDirectory();
        if (!cancelled && ready) {
          setNotice("Contacts à jour.");
        }
      } catch {
        if (!cancelled) {
          setAuthMode("guest");
          setNotice("Connexion indisponible. Réessaie après le login.");
        }
      }
    }

    void load();

    return () => {
      cancelled = true;
    };
  }, []);

  async function onSendRequest() {
    if (!email.trim()) {
      setNotice("Saisis l'email d'un compte déjà inscrit.");
      return;
    }

    setIsSending(true);

    try {
      const response = await fetch("/api/teacher/contacts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      const payload = (await response.json()) as { error?: string };

      if (!response.ok) {
        setNotice(payload.error ?? "Impossible d'envoyer la demande.");
        return;
      }

      setEmail("");
      const ready = await loadDirectory();
      if (ready) {
        setNotice("Demande de contact envoyée.");
      }
    } catch {
      setNotice("Erreur réseau pendant l'envoi de la demande.");
    } finally {
      setIsSending(false);
    }
  }

  async function onCancelRequest(requestId: string) {
    const response = await fetch(`/api/teacher/contacts/requests/${requestId}`, {
      method: "DELETE",
    });
    const payload = (await response.json()) as { error?: string };

    if (!response.ok) {
      setNotice(payload.error ?? "Impossible d'annuler la demande.");
      return;
    }

    const ready = await loadDirectory();
    if (ready) {
      setNotice("Demande annulée.");
    }
  }

  async function onRemoveContact(userId: string) {
    const confirmed = window.confirm("Retirer ce contact ? Il sort aussi de tes groupes.");

    if (!confirmed) {
      return;
    }

    const response = await fetch(`/api/teacher/contacts/${userId}`, { method: "DELETE" });
    const payload = (await response.json()) as { error?: string };

    if (!response.ok) {
      setNotice(payload.error ?? "Impossible de retirer le contact.");
      return;
    }

    const ready = await loadDirectory();
    if (ready) {
      setNotice("Contact retiré.");
    }
  }

  async function onRemoveTrust(senderUserId: string, success: string, confirmText: string) {
    const confirmed = window.confirm(confirmText);

    if (!confirmed) {
      return;
    }

    const response = await fetch(`/api/teacher/trusted-senders/${senderUserId}`, {
      method: "DELETE",
    });
    const payload = (await response.json()) as { error?: string };

    if (!response.ok) {
      setNotice(payload.error ?? "Impossible de mettre à jour cette liste.");
      return;
    }

    const ready = await loadDirectory();
    if (ready) {
      setNotice(success);
    }
  }

  async function onCreateGroup() {
    if (groupName.trim().length < 2) {
      setNotice("Le nom du groupe doit faire au moins 2 caractères.");
      return;
    }

    setIsCreatingGroup(true);

    try {
      const response = await fetch("/api/teacher/contact-groups", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: groupName.trim() }),
      });
      const payload = (await response.json()) as { error?: string };

      if (!response.ok) {
        setNotice(payload.error ?? "Impossible de créer le groupe.");
        return;
      }

      setGroupName("");
      const ready = await loadDirectory();
      if (ready) {
        setNotice("Groupe créé.");
      }
    } catch {
      setNotice("Erreur réseau pendant la création du groupe.");
    } finally {
      setIsCreatingGroup(false);
    }
  }

  if (authMode !== "auth") {
    return (
      <main className="w-full max-w-screen-2xl mx-auto px-4 py-8">
        <div className="teacher-chrome">
          <h1 className="font-title text-2xl font-bold" style={{ color: "#1c2857" }}>
            Contacts
          </h1>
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
        <div>
          <h1 className="font-title text-2xl font-bold" style={{ color: "#1c2857" }}>
            Contacts
          </h1>
          <p className="text-sm" style={{ color: "#64748b", marginTop: "4px" }}>
            Les contacts servent aux groupes. Un partage de ressource peut partir sans demande de
            contact : il reste en attente jusqu&apos;à acceptation.
          </p>
        </div>
        {verified === false ? (
          <p className="text-sm" style={{ color: "#c0392b" }}>
            Ton compte n&apos;est pas encore vérifié. Les demandes de contact restent fermées.{" "}
            <Link href="/teacher/verification" style={{ color: "#6b4d91", fontWeight: 600 }}>
              Vérifier que je suis enseignant
            </Link>
          </p>
        ) : null}
        <p className="text-sm" style={{ color: "#64748b" }}>
          {notice}{" "}
          <Link href="/teacher/notifications" style={{ color: "#6b4d91", fontWeight: 600 }}>
            Voir les notifications
          </Link>
        </p>
      </div>

      <section style={sectionCardStyle}>
        <h2 className="font-title font-bold text-lg" style={{ color: "#1c2857" }}>
          Ajouter un contact
        </h2>
        <p className="text-sm" style={{ color: "#64748b", margin: 0 }}>
          L&apos;email doit déjà exister dans Usako School. La personne accepte ou refuse depuis ses
          notifications.
        </p>
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
          <input
            className={inputClassName}
            style={{ color: "#1c2857", flex: "1", minWidth: "220px" }}
            type="email"
            value={email}
            placeholder="collegue@ecole.fr"
            aria-label="Email du contact"
            onChange={(event) => setEmail(event.target.value)}
          />
          <button
            type="button"
            className="rounded-xl text-sm font-bold text-white cursor-pointer disabled:opacity-60"
            style={{
              background: "linear-gradient(135deg, #8662af, #6b4d91)",
              padding: "10px 20px",
            }}
            disabled={isSending || verified === false}
            onClick={() => void onSendRequest()}
          >
            {isSending ? "Envoi..." : "Envoyer la demande"}
          </button>
        </div>
      </section>

      <section style={sectionCardStyle}>
        <h2 className="font-title font-bold text-lg" style={{ color: "#1c2857" }}>
          Groupes privés
        </h2>
        <p className="text-sm" style={{ color: "#64748b", margin: 0 }}>
          Un groupe rassemble des contacts acceptés. Chaque membre reçoit le partage en attente,
          sauf s&apos;il te fait déjà confiance.
        </p>
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
          <input
            className={inputClassName}
            style={{ color: "#1c2857", flex: "1", minWidth: "220px" }}
            value={groupName}
            placeholder="Nom du groupe"
            aria-label="Nom du groupe"
            onChange={(event) => setGroupName(event.target.value)}
          />
          <button
            type="button"
            className="rounded-xl text-sm font-bold text-white cursor-pointer disabled:opacity-60"
            style={{
              background: "linear-gradient(135deg, #8662af, #6b4d91)",
              padding: "10px 20px",
            }}
            disabled={isCreatingGroup}
            onClick={() => void onCreateGroup()}
          >
            {isCreatingGroup ? "Création..." : "Créer le groupe"}
          </button>
        </div>

        {groups.length === 0 ? (
          <p className="text-sm" style={{ color: "#64748b", margin: 0 }}>
            Aucun groupe.
          </p>
        ) : (
          groups.map((group) => (
            <GroupCard
              key={group.id}
              group={group}
              contacts={contacts}
              onChanged={loadDirectory}
              onNotice={setNotice}
            />
          ))
        )}
      </section>

      <section style={sectionCardStyle}>
        <h2 className="font-title font-bold text-lg" style={{ color: "#1c2857" }}>
          Demandes envoyées
        </h2>
        {outgoing.length === 0 ? (
          <p className="text-sm" style={{ color: "#64748b", margin: 0 }}>
            Aucune demande en attente.
          </p>
        ) : (
          outgoing.map((request) => (
            <div
              key={request.id}
              style={{
                display: "flex",
                justifyContent: "space-between",
                gap: "12px",
                flexWrap: "wrap",
                alignItems: "center",
              }}
            >
              <span className="text-sm" style={{ color: "#1c2857" }}>
                {personLabel(request.user)}
              </span>
              <button
                type="button"
                className="rounded-xl text-sm font-semibold cursor-pointer"
                style={{
                  background: "rgba(134,98,175,0.1)",
                  color: "#6b4d91",
                  padding: "8px 14px",
                }}
                onClick={() => void onCancelRequest(request.id)}
              >
                Annuler
              </button>
            </div>
          ))
        )}
      </section>

      <section style={sectionCardStyle}>
        <h2 className="font-title font-bold text-lg" style={{ color: "#1c2857" }}>
          Contacts acceptés
        </h2>
        {contacts.length === 0 ? (
          <p className="text-sm" style={{ color: "#64748b", margin: 0 }}>
            Pas encore de contact. Une demande acceptée apparaît des deux côtés.
          </p>
        ) : (
          contacts.map((contact) => (
            <div
              key={contact.user.id}
              style={{
                display: "flex",
                justifyContent: "space-between",
                gap: "12px",
                flexWrap: "wrap",
                alignItems: "center",
              }}
            >
              <span className="text-sm" style={{ color: "#1c2857" }}>
                {personLabel(contact.user)}
              </span>
              <button
                type="button"
                className="rounded-xl text-sm font-semibold cursor-pointer"
                style={{
                  background: "rgba(242,139,130,0.12)",
                  color: "#c0392b",
                  padding: "8px 14px",
                }}
                onClick={() => void onRemoveContact(contact.user.id)}
              >
                Retirer
              </button>
            </div>
          ))
        )}
      </section>

      <section style={sectionCardStyle}>
        <h2 className="font-title font-bold text-lg" style={{ color: "#1c2857" }}>
          Expéditeurs de confiance
        </h2>
        <p className="text-sm" style={{ color: "#64748b", margin: 0 }}>
          Leurs prochains partages arrivent directement dans ta bibliothèque.
        </p>
        {trusted.length === 0 ? (
          <p className="text-sm" style={{ color: "#64748b", margin: 0 }}>
            Personne pour le moment. Accepter un partage en attente ajoute l&apos;expéditeur ici.
          </p>
        ) : (
          trusted.map((entry) => (
            <div
              key={entry.id}
              style={{
                display: "flex",
                justifyContent: "space-between",
                gap: "12px",
                flexWrap: "wrap",
                alignItems: "center",
              }}
            >
              <span className="text-sm" style={{ color: "#1c2857" }}>
                {personLabel(entry.user)}
              </span>
              <button
                type="button"
                className="rounded-xl text-sm font-semibold cursor-pointer"
                style={{
                  background: "rgba(134,98,175,0.1)",
                  color: "#6b4d91",
                  padding: "8px 14px",
                }}
                onClick={() =>
                  void onRemoveTrust(
                    entry.user.id,
                    "Expéditeur retiré. Ses prochains partages reviendront en attente.",
                    "Retirer cet expéditeur de confiance ? Ses prochains partages reviendront en attente.",
                  )
                }
              >
                Retirer
              </button>
            </div>
          ))
        )}
      </section>

      <section style={sectionCardStyle}>
        <h2 className="font-title font-bold text-lg" style={{ color: "#1c2857" }}>
          Comptes bloqués
        </h2>
        <p className="text-sm" style={{ color: "#64748b", margin: 0 }}>
          Un compte bloqué ne peut plus t&apos;envoyer de ressources.
        </p>
        {blocked.length === 0 ? (
          <p className="text-sm" style={{ color: "#64748b", margin: 0 }}>
            Aucun compte bloqué.
          </p>
        ) : (
          blocked.map((entry) => (
            <div
              key={entry.id}
              style={{
                display: "flex",
                justifyContent: "space-between",
                gap: "12px",
                flexWrap: "wrap",
                alignItems: "center",
              }}
            >
              <span className="text-sm" style={{ color: "#1c2857" }}>
                {personLabel(entry.user)}
              </span>
              <button
                type="button"
                className="rounded-xl text-sm font-semibold cursor-pointer"
                style={{
                  background: "rgba(242,139,130,0.12)",
                  color: "#c0392b",
                  padding: "8px 14px",
                }}
                onClick={() =>
                  void onRemoveTrust(
                    entry.user.id,
                    "Compte débloqué. Ses prochains partages reviendront en attente.",
                    "Débloquer ce compte ? Ses prochains partages reviendront en attente.",
                  )
                }
              >
                Débloquer
              </button>
            </div>
          ))
        )}
      </section>
    </main>
  );
}

function GroupCard({
  group,
  contacts,
  onChanged,
  onNotice,
}: {
  group: ContactGroup;
  contacts: ContactEntry[];
  onChanged: () => Promise<boolean>;
  onNotice: (message: string) => void;
}) {
  const [name, setName] = useState(group.name);
  const [memberId, setMemberId] = useState("");
  const memberIds = new Set(group.members.map((member) => member.user.id));
  const available = contacts.filter(
    (contact) => !memberIds.has(contact.user.id) && contact.user.verified !== false,
  );

  async function onRename() {
    const response = await fetch(`/api/teacher/contact-groups/${group.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: name.trim() }),
    });
    const payload = (await response.json()) as { error?: string };

    if (!response.ok) {
      onNotice(payload.error ?? "Impossible de renommer le groupe.");
      return;
    }

    const ready = await onChanged();
    if (ready) {
      onNotice("Groupe renommé.");
    }
  }

  async function onDelete() {
    const confirmed = window.confirm(
      `Supprimer le groupe "${group.name}" ? Les partages de ce groupe seront retirés.`,
    );

    if (!confirmed) {
      return;
    }

    const response = await fetch(`/api/teacher/contact-groups/${group.id}`, { method: "DELETE" });
    const payload = (await response.json()) as { error?: string };

    if (!response.ok) {
      onNotice(payload.error ?? "Impossible de supprimer le groupe.");
      return;
    }

    const ready = await onChanged();
    if (ready) {
      onNotice("Groupe supprimé.");
    }
  }

  async function onAddMember() {
    if (!memberId) {
      onNotice("Choisis un contact à ajouter au groupe.");
      return;
    }

    const response = await fetch(`/api/teacher/contact-groups/${group.id}/members`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: memberId }),
    });
    const payload = (await response.json()) as { error?: string };

    if (!response.ok) {
      onNotice(payload.error ?? "Impossible d'ajouter le membre.");
      return;
    }

    setMemberId("");
    const ready = await onChanged();
    if (ready) {
      onNotice("Membre ajouté au groupe.");
    }
  }

  async function onRemoveMember(userId: string) {
    const response = await fetch(`/api/teacher/contact-groups/${group.id}/members/${userId}`, {
      method: "DELETE",
    });
    const payload = (await response.json()) as { error?: string };

    if (!response.ok) {
      onNotice(payload.error ?? "Impossible de retirer le membre.");
      return;
    }

    const ready = await onChanged();
    if (ready) {
      onNotice("Membre retiré du groupe.");
    }
  }

  return (
    <div
      style={{
        border: "1px solid rgba(134,98,175,0.18)",
        borderRadius: "12px",
        padding: "14px",
        display: "flex",
        flexDirection: "column",
        gap: "10px",
      }}
    >
      <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
        <input
          className={inputClassName}
          style={{ color: "#1c2857", flex: "1", minWidth: "180px" }}
          value={name}
          aria-label={`Nom du groupe ${group.name}`}
          onChange={(event) => setName(event.target.value)}
        />
        <button
          type="button"
          className="rounded-xl text-sm font-semibold cursor-pointer"
          style={{ background: "rgba(134,98,175,0.1)", color: "#6b4d91", padding: "8px 14px" }}
          onClick={() => void onRename()}
        >
          Renommer
        </button>
        <button
          type="button"
          className="rounded-xl text-sm font-semibold cursor-pointer"
          style={{ background: "rgba(242,139,130,0.12)", color: "#c0392b", padding: "8px 14px" }}
          onClick={() => void onDelete()}
        >
          Supprimer
        </button>
      </div>

      {group.members.length === 0 ? (
        <p className="text-sm" style={{ color: "#64748b", margin: 0 }}>
          Groupe vide.
        </p>
      ) : (
        group.members.map((member) => (
          <div
            key={member.user.id}
            style={{
              display: "flex",
              justifyContent: "space-between",
              gap: "8px",
              alignItems: "center",
            }}
          >
            <span className="text-sm" style={{ color: "#1c2857" }}>
              {personLabel(member.user)}
            </span>
            <button
              type="button"
              className="rounded-xl text-xs font-semibold cursor-pointer"
              style={{ background: "rgba(134,98,175,0.1)", color: "#6b4d91", padding: "6px 12px" }}
              onClick={() => void onRemoveMember(member.user.id)}
            >
              Retirer
            </button>
          </div>
        ))
      )}

      <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
        <select
          className={inputClassName}
          style={{ color: "#1c2857", flex: "1", minWidth: "180px" }}
          value={memberId}
          aria-label={`Ajouter un contact au groupe ${group.name}`}
          onChange={(event) => setMemberId(event.target.value)}
        >
          <option value="">Choisir un contact</option>
          {available.map((contact) => (
            <option key={contact.user.id} value={contact.user.id}>
              {personLabel(contact.user)}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="rounded-xl text-sm font-bold text-white cursor-pointer"
          style={{ background: "linear-gradient(135deg, #8662af, #6b4d91)", padding: "10px 16px" }}
          onClick={() => void onAddMember()}
        >
          Ajouter
        </button>
      </div>
    </div>
  );
}
