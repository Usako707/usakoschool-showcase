"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

export type ShareSelection = {
  userIds: string[];
  groupIds: string[];
  emails: string[];
};

type DirectoryUser = {
  id: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  verified?: boolean;
};

type DirectoryGroup = {
  id: string;
  name: string;
};

type ShareStatus = "pending" | "accepted" | "declined";

type SharePayload = {
  status: ShareStatus;
  user: DirectoryUser | null;
  group: { id: string; name: string } | null;
};

function statusSuffix(status?: ShareStatus) {
  if (status === "pending") {
    return "en attente";
  }

  if (status === "accepted") {
    return "accepté";
  }

  if (status === "declined") {
    return "refusé";
  }

  return undefined;
}

type Props = {
  resourceId: string | null;
  value: ShareSelection;
  onChange: (selection: ShareSelection) => void;
  onLoadedResourceId?: (resourceId: string) => void;
  lockedMessage?: string;
  showVerifyLink?: boolean;
};

function personLabel(user: DirectoryUser, suffix?: string) {
  const name = [user.firstName, user.lastName].filter(Boolean).join(" ").trim();
  const base = name ? `${name} (${user.email})` : user.email;
  return suffix ? `${base} (${suffix})` : base;
}

export function ResourceShareFields({
  resourceId,
  value,
  onChange,
  onLoadedResourceId,
  lockedMessage,
  showVerifyLink = true,
}: Props) {
  const [contacts, setContacts] = useState<DirectoryUser[]>([]);
  const [groups, setGroups] = useState<DirectoryGroup[]>([]);
  const [extraUsers, setExtraUsers] = useState<DirectoryUser[]>([]);
  const [statusByUserId, setStatusByUserId] = useState<Record<string, ShareStatus>>({});
  const [emailDraft, setEmailDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const onChangeRef = useRef(onChange);
  const onLoadedRef = useRef(onLoadedResourceId);
  onChangeRef.current = onChange;
  onLoadedRef.current = onLoadedResourceId;

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setLoading(true);
      setError("");
      setExtraUsers([]);

      try {
        const [contactsResponse, groupsResponse, sharesResponse] = await Promise.all([
          fetch("/api/teacher/contacts"),
          fetch("/api/teacher/contact-groups"),
          resourceId ? fetch(`/api/teacher/resources/${resourceId}/shares`) : Promise.resolve(null),
        ]);

        const contactsPayload = (await contactsResponse.json()) as {
          contacts?: Array<{ user: DirectoryUser }>;
          error?: string;
        };
        const groupsPayload = (await groupsResponse.json()) as {
          groups?: DirectoryGroup[];
          error?: string;
        };

        if (!contactsResponse.ok || !groupsResponse.ok) {
          if (!cancelled) {
            setError(
              contactsPayload.error ?? groupsPayload.error ?? "Impossible de charger les contacts.",
            );
          }
          return;
        }

        const shareUsers: DirectoryUser[] = [];
        const selectedUserIds: string[] = [];
        const selectedGroupIds = new Set<string>();
        const nextStatus: Record<string, ShareStatus> = {};

        if (sharesResponse) {
          const sharesPayload = (await sharesResponse.json()) as {
            shares?: SharePayload[];
            error?: string;
          };

          if (!sharesResponse.ok) {
            if (!cancelled) {
              setError(sharesPayload.error ?? "Impossible de charger les partages.");
            }
            return;
          }

          for (const share of sharesPayload.shares ?? []) {
            if (share.user) {
              shareUsers.push(share.user);
              nextStatus[share.user.id] = share.status;
              if (share.status !== "declined") {
                selectedUserIds.push(share.user.id);
              }
            }
            if (share.group && share.status !== "declined") {
              selectedGroupIds.add(share.group.id);
            }
          }
        }

        if (cancelled) {
          return;
        }

        const loadedContacts = (contactsPayload.contacts ?? [])
          .map((contact) => contact.user)
          .filter((user) => user.verified !== false);
        const contactIds = new Set(loadedContacts.map((contact) => contact.id));
        setContacts(loadedContacts);
        setGroups(groupsPayload.groups ?? []);
        setExtraUsers(shareUsers.filter((user) => !contactIds.has(user.id)));
        setStatusByUserId(nextStatus);

        if (resourceId) {
          onChangeRef.current({
            userIds: selectedUserIds,
            groupIds: [...selectedGroupIds],
            emails: [],
          });
          onLoadedRef.current?.(resourceId);
        }
      } catch {
        if (!cancelled) {
          setError("Erreur réseau pendant le chargement des contacts.");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void load();

    return () => {
      cancelled = true;
    };
  }, [resourceId]);

  function toggleUser(userId: string) {
    const userIds = value.userIds.includes(userId)
      ? value.userIds.filter((id) => id !== userId)
      : [...value.userIds, userId];
    onChange({ userIds, groupIds: value.groupIds, emails: value.emails });
  }

  function toggleGroup(groupId: string) {
    const groupIds = value.groupIds.includes(groupId)
      ? value.groupIds.filter((id) => id !== groupId)
      : [...value.groupIds, groupId];
    onChange({ userIds: value.userIds, groupIds, emails: value.emails });
  }

  function addEmail() {
    const email = emailDraft.trim().toLowerCase();

    if (!email.includes("@") || !email.split("@")[1]) {
      setError("Saisis un email déjà inscrit.");
      return;
    }

    setError("");
    setEmailDraft("");

    if (value.emails.includes(email)) {
      return;
    }

    onChange({
      userIds: value.userIds,
      groupIds: value.groupIds,
      emails: [...value.emails, email],
    });
  }

  function removeEmail(email: string) {
    onChange({
      userIds: value.userIds,
      groupIds: value.groupIds,
      emails: value.emails.filter((item) => item !== email),
    });
  }

  const labelStyle = {
    color: "#94a3b8",
    fontSize: "12px",
    fontWeight: 600,
    letterSpacing: "0.04em",
    textTransform: "uppercase" as const,
  };

  return (
    <fieldset
      style={{
        border: "1px solid rgba(134,98,175,0.2)",
        borderRadius: "12px",
        padding: "14px",
        display: "flex",
        flexDirection: "column",
        gap: "12px",
      }}
    >
      <legend className="text-sm font-semibold" style={{ color: "#1c2857", padding: "0 6px" }}>
        Partager
      </legend>
      <p className="text-xs" style={{ color: "#64748b", margin: 0 }}>
        {lockedMessage ? (
          <>
            {lockedMessage}
            {showVerifyLink ? (
              <>
                {" "}
                <Link href="/teacher/verification" style={{ color: "#6b4d91", fontWeight: 600 }}>
                  Vérifier que je suis enseignant
                </Link>
              </>
            ) : null}
          </>
        ) : (
          <>
            Le premier envoi reste en attente, sauf si tu es déjà un expéditeur de confiance pour
            cette personne. Un refus bloque les envois suivants. Lecture et téléchargement
            uniquement. La fiche suit tes mises à jour. La destinataire peut garder une copie pour
            une version fixe.{" "}
            <Link href="/teacher/contacts" style={{ color: "#6b4d91", fontWeight: 600 }}>
              Gérer les contacts
            </Link>
          </>
        )}
      </p>

      {!lockedMessage && loading ? (
        <p className="text-sm" style={{ color: "#94a3b8", margin: 0 }}>
          Chargement...
        </p>
      ) : null}
      {!lockedMessage && error ? (
        <p className="text-sm" style={{ color: "#c0392b", margin: 0 }}>
          {error}
        </p>
      ) : null}

      {!lockedMessage && !loading && !error ? (
        <>
          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            <span style={labelStyle}>Contacts</span>
            {contacts.length === 0 && extraUsers.length === 0 ? (
              <p className="text-sm" style={{ color: "#64748b", margin: 0 }}>
                Aucun contact accepté pour le moment.
              </p>
            ) : (
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "6px",
                  maxHeight: "180px",
                  overflowY: "auto",
                }}
              >
                {contacts.map((contact) => (
                  <label
                    key={contact.id}
                    className="text-sm"
                    style={{ display: "flex", gap: "8px", alignItems: "center", color: "#1c2857" }}
                  >
                    <input
                      type="checkbox"
                      checked={value.userIds.includes(contact.id)}
                      onChange={() => toggleUser(contact.id)}
                    />
                    {personLabel(contact, statusSuffix(statusByUserId[contact.id]))}
                  </label>
                ))}
                {extraUsers.map((contact) => (
                  <label
                    key={contact.id}
                    className="text-sm"
                    style={{ display: "flex", gap: "8px", alignItems: "center", color: "#1c2857" }}
                  >
                    <input
                      type="checkbox"
                      checked={value.userIds.includes(contact.id)}
                      onChange={() => toggleUser(contact.id)}
                    />
                    {personLabel(
                      contact,
                      statusSuffix(statusByUserId[contact.id]) ?? "hors contacts",
                    )}
                  </label>
                ))}
              </div>
            )}
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            <span style={labelStyle}>Groupes</span>
            <p className="text-xs" style={{ color: "#64748b", margin: 0 }}>
              Chaque membre reçoit le partage en attente, sauf s&apos;il te fait déjà confiance.
            </p>
            {groups.length === 0 ? (
              <p className="text-sm" style={{ color: "#64748b", margin: 0 }}>
                Aucun groupe. Crée-en un depuis Contacts.
              </p>
            ) : (
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "6px",
                  maxHeight: "160px",
                  overflowY: "auto",
                }}
              >
                {groups.map((group) => (
                  <label
                    key={group.id}
                    className="text-sm"
                    style={{ display: "flex", gap: "8px", alignItems: "center", color: "#1c2857" }}
                  >
                    <input
                      type="checkbox"
                      checked={value.groupIds.includes(group.id)}
                      onChange={() => toggleGroup(group.id)}
                    />
                    {group.name}
                  </label>
                ))}
              </div>
            )}
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            <span style={labelStyle}>Email, sans contact préalable</span>
            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
              <input
                type="email"
                value={emailDraft}
                placeholder="collegue@ecole.fr"
                aria-label="Email du destinataire"
                onChange={(event) => setEmailDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    addEmail();
                  }
                }}
                style={{
                  flex: "1",
                  minWidth: "180px",
                  border: "1px solid #e2e8f0",
                  borderRadius: "10px",
                  padding: "8px 10px",
                  color: "#1c2857",
                  fontSize: "14px",
                }}
              />
              <button
                type="button"
                className="rounded-xl text-sm font-semibold cursor-pointer"
                style={{
                  background: "rgba(134,98,175,0.1)",
                  color: "#6b4d91",
                  padding: "8px 14px",
                }}
                onClick={addEmail}
              >
                Ajouter
              </button>
            </div>
            {value.emails.map((email) => (
              <div
                key={email}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  gap: "8px",
                  alignItems: "center",
                }}
              >
                <span className="text-sm" style={{ color: "#1c2857" }}>
                  {email}
                </span>
                <button
                  type="button"
                  className="text-xs font-semibold cursor-pointer"
                  style={{ color: "#c0392b", background: "transparent", border: 0 }}
                  onClick={() => removeEmail(email)}
                >
                  Retirer
                </button>
              </div>
            ))}
          </div>
        </>
      ) : null}
    </fieldset>
  );
}
