"use client";

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { useApi } from "@/api/ApiProvider";
import { ApiError } from "@/api/client";
import { useAuth } from "@/auth/AuthContext";
import { PixelButton, PixelDivider, PixelIcon, PixelModal } from "@/components/PixelUI";
import type { MeProfile } from "@/contracts/api";
import { getMessages } from "@/i18n/messages";
import "./ProfileBar.css";

export interface ProfileBarProps {
  onProfileChange?: (profile: MeProfile | null) => void;
  onSignInRequest?: () => void;
  leftSlot?: ReactNode;
  extraActions?: ReactNode;
}

export function ProfileBar({
  onProfileChange,
  onSignInRequest,
  leftSlot,
  extraActions,
}: ProfileBarProps) {
  const { userId, isAuthenticated, signOut } = useAuth();
  const { client } = useApi();
  const messages = getMessages();

  const [profile, setProfile] = useState<MeProfile | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [nameInput, setNameInput] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!isAuthenticated) {
      const id = setTimeout(() => {
        if (!cancelled) {
          setProfile(null);
          onProfileChange?.(null);
        }
      }, 0);
      return () => {
        cancelled = true;
        clearTimeout(id);
      };
    }

    void client
      .getMe()
      .then((loaded) => {
        if (cancelled) return;
        setProfile(loaded);
        setNameInput(loaded.displayName);
        onProfileChange?.(loaded);
      })
      .catch(() => {
        if (!cancelled) setProfile(null);
      });

    return () => {
      cancelled = true;
    };
  }, [client, isAuthenticated, onProfileChange, userId]);

  const handleSaveName = async (e: FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    const trimmed = nameInput.trim();
    if (!trimmed) return;

    setSaving(true);
    setError(null);
    try {
      const updated = await client.patchMe({
        displayName: trimmed,
        expectedVersion: profile.version,
      });
      setProfile(updated);
      setNameInput(updated.displayName);
      onProfileChange?.(updated);
      setModalOpen(false);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === "VERSION_CONFLICT") {
          try {
            const latest = await client.getMe();
            setProfile(latest);
            onProfileChange?.(latest);
          } catch {
            // Keep conflict error visible if refresh fails.
          }
        }
        setError(messages.errors[err.code]);
      } else {
        setError(messages.errors.TEMPORARILY_UNAVAILABLE);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <header className="nook-hud">
        <div className="nook-hud__left">
          <div className="nook-hud__brand">
            <Link href="/" className="nook-hud__wordmark">
              {messages.app.name}
            </Link>
            <PixelIcon name="sparkle" className="nook-hud__brand-sparkle" />
          </div>
          {leftSlot}
        </div>

        <div className="nook-hud__actions">
          {extraActions}

          {isAuthenticated ? (
            <button
              type="button"
              className="nook-hud__avatar"
              aria-label={profile?.displayName ?? messages.auth.editProfile}
              title={profile?.displayName ?? messages.auth.editProfile}
              onClick={() => {
                setNameInput(profile?.displayName ?? "");
                setError(null);
                setModalOpen(true);
              }}
            >
              {(profile?.displayName?.trim().charAt(0) || "N").toUpperCase()}
            </button>
          ) : (
            onSignInRequest && (
              <PixelButton variant="midnight" icon="profile" onClick={onSignInRequest}>
                {messages.auth.signInAction}
              </PixelButton>
            )
          )}
        </div>
      </header>

      {modalOpen && (
          <PixelModal labelledBy="profile-modal-title" onClose={() => setModalOpen(false)} closeDisabled={saving} closeLabel={messages.app.close}>
            <div className="pixel-modal__header">
              <h2 id="profile-modal-title" className="pixel-modal__title">
                {messages.auth.editProfile}
              </h2>
            </div>
            <PixelDivider />

            {error && (
              <p className="nook-alert nook-alert-error" role="alert" style={{ margin: 0 }}>
                {error}
              </p>
            )}

            <form
              onSubmit={handleSaveName}
              style={{ display: "flex", flexDirection: "column", gap: "16px" }}
            >
              <label className="nook-label">
                <span>{messages.auth.displayNameLabel}</span>
                <input
                  type="text"
                  className="nook-input"
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  maxLength={40}
                  required
                />
              </label>

              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  gap: "8px",
                  flexWrap: "wrap",
                }}
              >
                <PixelButton
                  variant="midnight"
                  className="nook-btn"
                  onClick={() => {
                    setModalOpen(false);
                    signOut();
                  }}
                >
                  {messages.auth.signOutAction}
                </PixelButton>
                <PixelButton
                  type="submit"
                  variant="honey"
                  className="nook-btn nook-btn-primary"
                  disabled={saving}
                >
                  {saving ? messages.app.saving : messages.auth.saveProfile}
                </PixelButton>
              </div>
            </form>
          </PixelModal>
      )}
    </>
  );
}
