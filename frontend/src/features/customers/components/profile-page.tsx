"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Camera, Check, Copy, Download, LocateFixed, Share2 } from "lucide-react";
import { useAuth, useAuthHydrated, type AuthUser, type ProfileGender } from "@/features/auth/store";
import { api, ApiError } from "@/shared/lib/api";
import { publicEmail } from "@/shared/lib/email";
import { getExactPosition, getQuickPosition, locateExactPlace } from "@/shared/lib/geo";
import { mediaUrl } from "@/shared/lib/stable-image";
import { cn } from "@/shared/lib/cn";
import { missingProfileFields } from "../lib/profile-completeness";
import { ProfileStatusBadge } from "./profile-status-badge";
import { SavedAddressesSection } from "@/features/addresses/saved-addresses-section";

type FormState = {
  nickname: string;
  email: string;
  gender: ProfileGender | "";
  personalAddress: string;
  pincode: string;
  addressLatitude: number | null;
  addressLongitude: number | null;
};

const GENDERS: { value: ProfileGender; label: string }[] = [
  { value: "MALE", label: "Male" },
  { value: "FEMALE", label: "Female" },
  { value: "OTHER", label: "Other" },
];

function fromUser(user: AuthUser): FormState {
  return {
    nickname: user.nickname ?? "",
    email: publicEmail(user.email),
    gender: user.gender ?? "",
    personalAddress: user.personalAddress ?? "",
    pincode: user.pincode ?? "",
    addressLatitude: user.addressLatitude ?? null,
    addressLongitude: user.addressLongitude ?? null,
  };
}

function pinFromText(value: string) {
  return value.match(/\b(\d{6})\b/)?.[1] ?? "";
}

export function ProfilePage() {
  const router = useRouter();
  const ready = useAuthHydrated();
  const user = useAuth((s) => s.user);
  const token = useAuth((s) => s.accessToken);
  const updateUser = useAuth((s) => s.updateUser);
  const photoRef = useRef<HTMLInputElement>(null);
  const [form, setForm] = useState<FormState | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [locateBusy, setLocateBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!ready) return;
    if (!user) router.replace("/login?next=/account");
  }, [ready, user, router]);

  useEffect(() => {
    if (!user) return;
    setForm((current) => current ?? fromUser(user));
  }, [user]);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    api<AuthUser>("/auth/me", { token })
      .then((res) => {
        if (cancelled || !res.data) return;
        updateUser(res.data);
        setForm(fromUser(res.data));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [token, updateUser]);

  const draft = useMemo(() => {
    if (!user || !form) return user;
    return {
      ...user,
      nickname: form.nickname,
      email: form.email,
      gender: form.gender || null,
      personalAddress: form.personalAddress,
      pincode: form.pincode,
    };
  }, [user, form]);

  const missing = missingProfileFields(draft);
  const status = missing.length ? "PENDING" : "COMPLETE";

  if (!ready || !user || !form) {
    return <p className="px-1 py-10 text-sm text-[var(--text-muted)]">Loading profile…</p>;
  }

  function patch<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((current) => (current ? { ...current, [key]: value } : current));
    setSaved(false);
    setError("");
  }

  async function onPhoto(file?: File | null) {
    if (!file) return;
    setPhotoBusy(true);
    setError("");
    try {
      const body = new FormData();
      body.append("photo", file);
      const res = await api<AuthUser>("/auth/me/avatar", { method: "POST", body });
      if (res.data) updateUser(res.data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not upload photo");
    } finally {
      setPhotoBusy(false);
    }
  }

  async function pickCurrentLocation() {
    setLocateBusy(true);
    setError("");
    try {
      const position = await getExactPosition(12000).catch(() => getQuickPosition(8000));
      const place = await locateExactPlace(position.coords.latitude, position.coords.longitude);
      const address = place.full || [place.line1, place.line2].filter(Boolean).join(", ");
      setForm((current) =>
        current
          ? {
              ...current,
              personalAddress: address,
              pincode: current.pincode || pinFromText(address),
              addressLatitude: position.coords.latitude,
              addressLongitude: position.coords.longitude,
            }
          : current,
      );
      setSaved(false);
    } catch {
      setError("Allow location access, or enter your address.");
    } finally {
      setLocateBusy(false);
    }
  }

  async function save() {
    if (!form) return;
    const next = form;
    setSaving(true);
    setError("");
    setSaved(false);
    try {
      const res = await api<AuthUser>("/auth/me", {
        method: "PATCH",
        body: JSON.stringify({
          nickname: next.nickname.trim(),
          email: next.email.trim(),
          gender: next.gender || null,
          personalAddress: next.personalAddress.trim(),
          pincode: next.pincode.replace(/\D/g, ""),
          addressLatitude: next.addressLatitude,
          addressLongitude: next.addressLongitude,
        }),
      });
      if (res.data) {
        updateUser(res.data);
        setForm(fromUser(res.data));
      }
      setSaved(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not save profile");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-lg px-1 pb-8 md:max-w-xl">
      <div className="flex items-center gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">My Profile</h1>
        <ProfileStatusBadge status={status} />
      </div>

      <section className="mt-5 flex items-center gap-4 rounded-3xl bg-white p-5 ring-1 ring-[var(--border)]">
        <button
          type="button"
          onClick={() => photoRef.current?.click()}
          className="relative inline-flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[var(--primary)] text-xl font-semibold text-white"
          aria-label="Profile photo"
        >
          {user.avatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={mediaUrl(user.avatarUrl)} alt="" className="h-full w-full object-cover" />
          ) : (
            user.fullName.charAt(0)
          )}
          <span className="absolute inset-x-0 bottom-0 flex items-center justify-center bg-black/45 py-1">
            <Camera className="h-3 w-3" aria-hidden />
          </span>
        </button>
        <input
          ref={photoRef}
          type="file"
          accept="image/*"
          className="sr-only"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            void onPhoto(file);
          }}
        />
        <div className="min-w-0">
          <p className="truncate text-lg font-semibold">{user.fullName}</p>
          <p className="truncate text-sm text-[var(--text-muted)]">{user.phone}</p>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            {photoBusy ? "Uploading…" : "Photo optional"}
          </p>
        </div>
      </section>

      <form
        className="mt-4 space-y-4 rounded-3xl bg-white p-5 ring-1 ring-[var(--border)]"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <Field label="Nick name" hint="Optional">
          <input value={form.nickname} onChange={(event) => patch("nickname", event.target.value)} className={inputClass(false)} />
        </Field>
        <Field label="Email" hint="Optional">
          <input type="email" value={form.email} onChange={(event) => patch("email", event.target.value)} className={inputClass(false)} />
        </Field>
        <Field label="Gender" hint="Optional">
          <div className="grid grid-cols-3 gap-2">
            {GENDERS.map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => patch("gender", option.value)}
                className={cn(
                  "h-11 rounded-2xl text-sm font-semibold ring-1",
                  form.gender === option.value
                    ? "bg-[var(--primary)] text-white ring-[var(--primary)]"
                    : "bg-white text-[var(--text)] ring-[var(--border)]",
                )}
              >
                {option.label}
              </button>
            ))}
          </div>
        </Field>
        <Field label="Address" hint="Optional">
          <button
            type="button"
            onClick={() => void pickCurrentLocation()}
            className="mb-2 inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-xs font-semibold text-[var(--primary)] ring-1 ring-[var(--border)]"
          >
            <LocateFixed className="h-3.5 w-3.5" aria-hidden />
            {locateBusy ? "Detecting…" : "Use current location"}
          </button>
          <textarea
            value={form.personalAddress}
            onChange={(event) => {
              const next = event.target.value;
              patch("personalAddress", next);
              if (!form.pincode) {
                const pin = pinFromText(next);
                if (pin) patch("pincode", pin);
              }
            }}
            rows={2}
            placeholder="House, street, city"
            className={cn(inputClass(false), "min-h-[72px] resize-none py-3")}
          />
        </Field>
        <Field label="Pincode" hint="Optional">
          <input
            inputMode="numeric"
            maxLength={6}
            value={form.pincode}
            onChange={(event) => patch("pincode", event.target.value.replace(/\D/g, "").slice(0, 6))}
            className={inputClass(false)}
          />
        </Field>

        {error ? <p className="text-sm text-rose-600">{error}</p> : null}
        {saved ? <p className="text-sm text-emerald-700">Saved.</p> : null}

        <button
          type="submit"
          disabled={saving}
          className="inline-flex h-12 w-full items-center justify-center rounded-full bg-[var(--primary)] text-sm font-semibold text-white disabled:opacity-60"
        >
          {saving ? "Saving…" : "Save"}
        </button>
      </form>

      <SavedAddressesSection />

      <ReferralShareCard userId={user.id} />
    </div>
  );
}

function ReferralShareCard({ userId }: { userId: string }) {
  const [copied, setCopied] = useState(false);
  const [installHint, setInstallHint] = useState("");
  const referralCode = userId.replace(/-/g, "").slice(0, 8).toUpperCase();
  const origin = typeof window !== "undefined" ? window.location.origin : "https://bookitall.in";
  const referralLink = `${origin}/?ref=${encodeURIComponent(referralCode)}`;

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(referralLink);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setInstallHint("Copy the link manually above to share.");
    }
  }

  async function shareApp() {
    const shareText = "Book hotels, tours, cabs & home services on Book It All. Open this link to install the app:";
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: "Book It All",
          text: shareText,
          url: referralLink,
        });
        return;
      } catch (err) {
        if ((err as { name?: string })?.name === "AbortError") return;
      }
    }
    await copyLink();
  }

  async function installApp() {
    setInstallHint("");
    if (typeof window === "undefined") return;
    if (
      window.matchMedia("(display-mode: standalone)").matches ||
      Boolean((navigator as Navigator & { standalone?: boolean }).standalone)
    ) {
      setInstallHint("Book It All is already installed on this device.");
      return;
    }
    const deferred = window.__biaDeferredPrompt;
    if (deferred) {
      try {
        await deferred.prompt();
        await deferred.userChoice;
        window.__biaDeferredPrompt = null;
        return;
      } catch {}
    }
    const isIos = /iPad|iPhone|iPod/.test(navigator.userAgent);
    setInstallHint(
      isIos
        ? "In Safari, tap Share then 'Add to Home Screen' to install Book It All."
        : "Open your browser menu (⋮) and tap 'Install app' or 'Add to Home screen'.",
    );
  }

  return (
    <section id="referral" className="mt-4 rounded-3xl bg-white p-5 ring-1 ring-[var(--border)]">
      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--primary)]">
        Refer &amp; Promote
      </p>
      <h2 className="mt-1 text-lg font-semibold text-[var(--text)]">Share Book It All app</h2>
      <p className="mt-1 text-sm text-[var(--text-muted)]">
        Share your referral link so friends can open and install the Book It All app.
      </p>

      <div className="mt-4 rounded-2xl border border-[var(--border)] bg-[#f8fafc] px-3.5 py-2.5">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
          Your referral link · Code {referralCode}
        </p>
        <p className="mt-1 truncate text-sm font-medium text-[var(--text)]">{referralLink}</p>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
        <button
          type="button"
          onClick={() => void shareApp()}
          className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-[var(--primary)] px-4 text-sm font-semibold text-white"
        >
          <Share2 className="h-4 w-4" aria-hidden />
          Share link
        </button>
        <button
          type="button"
          onClick={() => void copyLink()}
          className="inline-flex h-11 items-center justify-center gap-2 rounded-full border border-[var(--border)] bg-white px-4 text-sm font-semibold text-[var(--text)]"
        >
          {copied ? <Check className="h-4 w-4 text-emerald-600" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
          {copied ? "Copied!" : "Copy link"}
        </button>
        <button
          type="button"
          onClick={() => void installApp()}
          className="col-span-2 inline-flex h-11 items-center justify-center gap-2 rounded-full bg-[#0f3d38] px-4 text-sm font-semibold text-white sm:col-span-1"
        >
          <Download className="h-4 w-4" aria-hidden />
          Install app
        </button>
      </div>
      {installHint ? <p className="mt-2.5 text-xs text-[var(--text-muted)]">{installHint}</p> : null}
    </section>
  );
}

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <label className="block">
      <span className="flex items-center justify-between gap-3">
        <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--text-muted)]">{label}</span>
        {hint ? <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--text-muted)]">{hint}</span> : null}
      </span>
      <span className="mt-1.5 block">{children}</span>
    </label>
  );
}

function inputClass(missing: boolean) {
  return cn(
    "h-11 w-full rounded-2xl bg-white px-3 text-sm text-[var(--text)] outline-none ring-1",
    missing ? "bg-amber-50 ring-amber-300 focus:ring-amber-500" : "ring-[var(--border)] focus:ring-[var(--primary)]",
  );
}
