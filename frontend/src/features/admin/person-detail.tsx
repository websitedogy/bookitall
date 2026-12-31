"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { api } from "@/shared/lib/api";
import { useAdminAuth, isSuperAdmin } from "@/features/auth/store";
import { AdminCard, AdminHeader } from "@/features/admin/admin-shell";
import { EmptyState, ListingReviewActions, OrderPills, RowActions, StatusPill } from "@/features/admin/admin-ui";
import { AdminListingFields } from "@/features/admin/listing-detail-card";
import type { AdminListing, AdminUser } from "@/features/admin/types";
import { publicEmail } from "@/shared/lib/email";

export type AdminPerson = AdminUser & { listings?: AdminListing[] };

function VendorActions({
  user,
  busy,
  onStatus,
}: {
  user: AdminUser;
  busy: boolean;
  onStatus: (status: "ACTIVE" | "INACTIVE" | "SUSPENDED") => void;
}) {
  if (user.role === "SUPER_ADMIN") return null;
  const vendor = user.role !== "CUSTOMER";
  return (
    <RowActions
      items={[
        ...(vendor
          ? [
              { id: "enable", label: "Enable", disabled: busy || user.status === "ACTIVE", onClick: () => onStatus("ACTIVE"), tone: "primary" as const },
              { id: "disable", label: "Disable", disabled: busy || user.status === "INACTIVE", onClick: () => onStatus("INACTIVE") },
            ]
          : []),
        user.status !== "SUSPENDED"
          ? { id: "block", label: "Block", disabled: busy, onClick: () => onStatus("SUSPENDED"), tone: "danger" as const }
          : { id: "unblock", label: "Unblock", disabled: busy, onClick: () => onStatus("ACTIVE"), tone: "primary" as const },
      ]}
    />
  );
}

export function AdminPersonDetail({
  id,
  backHref,
  backLabel,
  highlightListingId,
}: {
  id: string;
  backHref: string;
  backLabel: string;
  highlightListingId?: string;
}) {
  const token = useAdminAuth((s) => s.accessToken);
  const canManage = isSuperAdmin(useAdminAuth((s) => s.user?.role));
  const router = useRouter();
  const [person, setPerson] = useState<AdminPerson | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [busyCredits, setBusyCredits] = useState(false);
  const [busyListing, setBusyListing] = useState("");
  const [creditAmount, setCreditAmount] = useState("");
  const [creditError, setCreditError] = useState("");
  const [note, setNote] = useState("");
  const [postTab, setPostTab] = useState<"accepted" | "rejected">("accepted");

  useEffect(() => {
    if (!token || !id) return;
    let live = true;
    setLoading(true);
    setError("");
    api<AdminPerson>(`/admin/users/${id}`, { token })
      .then((res) => {
        if (!live) return;
        const nextPerson = res.data ?? null;
        setPerson(nextPerson);
        if (highlightListingId && nextPerson?.listings) {
          const target = nextPerson.listings.find((row) => row.id === highlightListingId);
          if (target?.status === "REJECTED") setPostTab("rejected");
          else if (target?.status === "ACCEPTED" || target?.status === "HOLD") setPostTab("accepted");
        }
      })
      .catch((err) => {
        if (!live) return;
        setPerson(null);
        setError(err instanceof Error ? err.message : "Could not load profile");
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [id, token]);

  async function reviewListing(listingId: string, action: "accept" | "reject") {
    if (!token) return;
    setBusyListing(listingId);
    setNote("");
    try {
      await api(`/admin/listings/${listingId}/${action}`, { method: "PATCH", token });
      const res = await api<AdminPerson>(`/admin/users/${id}`, { token });
      setPerson(res.data ?? null);
      setNote(action === "accept" ? "Post accepted. Customers can see it now." : "Post rejected.");
    } catch (err) {
      setNote(err instanceof Error ? err.message : "Could not update listing.");
    } finally {
      setBusyListing("");
    }
  }

  async function setDriverVerification(verificationStatus: "PENDING" | "VERIFIED" | "REJECTED") {
    if (!token || person?.role !== "DRIVER") return;
    setBusy(true);
    setNote("");
    try {
      await api(`/admin/users/${id}/verification`, {
        method: "PATCH",
        token,
        body: JSON.stringify({ verificationStatus }),
      });
      const res = await api<AdminPerson>(`/admin/users/${id}`, { token });
      setPerson(res.data ?? null);
      setNote(
        verificationStatus === "VERIFIED"
          ? "Driver approved."
          : verificationStatus === "REJECTED"
            ? "Driver rejected."
            : "Driver verification reset to pending."
      );
    } catch (err) {
      setNote(err instanceof Error ? err.message : "Could not update driver verification.");
    } finally {
      setBusy(false);
    }
  }

  async function setStatus(status: "ACTIVE" | "INACTIVE" | "SUSPENDED") {
    if (!token) return;
    setBusy(true);
    try {
      await api(`/admin/users/${id}/status`, { method: "PATCH", token, body: JSON.stringify({ status }) });
      const res = await api<AdminPerson>(`/admin/users/${id}`, { token });
      setPerson(res.data ?? null);
      setNote(status === "ACTIVE" ? "Enabled." : status === "INACTIVE" ? "Disabled." : "Blocked.");
    } finally {
      setBusy(false);
    }
  }

  async function addCredits() {
    if (!token || !creditAmount) return;
    const points = Number(creditAmount);
    if (!Number.isInteger(points) || points < 1 || points > 1000000) {
      setCreditError("Enter a whole number between 1 and 1,000,000.");
      return;
    }
    setBusyCredits(true);
    setCreditError("");
    setNote("");
    try {
      const res = await api<{ creditPoints: number }>(`/admin/users/${id}/credits`, {
        method: "POST",
        token,
        body: JSON.stringify({ points }),
      });
      setPerson((current) => current ? { ...current, creditPoints: res.data?.creditPoints ?? current.creditPoints } : current);
      setCreditAmount("");
      setNote(`${points} credits added.`);
    } catch (err) {
      setCreditError(err instanceof Error ? err.message : "Could not add credits.");
    } finally {
      setBusyCredits(false);
    }
  }

  async function setCredits() {
    if (!token || creditAmount === "") return;
    const points = Number(creditAmount);
    if (!Number.isInteger(points) || points < 0 || points > 1000000) {
      setCreditError("Enter a whole number between 0 and 1,000,000.");
      return;
    }
    setBusyCredits(true);
    setCreditError("");
    setNote("");
    try {
      const res = await api<{ creditPoints: number }>(`/admin/users/${id}/credits`, {
        method: "PATCH",
        token,
        body: JSON.stringify({ points }),
      });
      setPerson((current) => current ? { ...current, creditPoints: res.data?.creditPoints ?? points } : current);
      setCreditAmount("");
      setNote(`Credit balance updated to ${points}.`);
    } catch (err) {
      setCreditError(err instanceof Error ? err.message : "Could not update credits.");
    } finally {
      setBusyCredits(false);
    }
  }

  useEffect(() => {
    if (!highlightListingId || !person) return;
    const timer = window.setTimeout(() => {
      document
        .getElementById(`vendor-listing-${highlightListingId}`)
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 120);
    return () => window.clearTimeout(timer);
  }, [highlightListingId, person, postTab]);

  if (loading) {
    return <p className="py-16 text-center text-sm text-slate-500">Loading profile…</p>;
  }

  if (error || !person) {
    return (
      <div>
        <button
          type="button"
          onClick={() => {
            if (window.history.length > 1) router.back();
            else router.push(backHref);
          }}
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" />
          {backLabel}
        </button>
        <AdminCard className="mt-4">
          <EmptyState>{error || "Profile not found."}</EmptyState>
        </AdminCard>
      </div>
    );
  }

  const listings = person.listings ?? [];
  const pendingPosts = listings.filter((row) => row.status === "PENDING");
  const acceptedPosts = listings.filter((row) => row.status === "ACCEPTED" || row.status === "HOLD");
  const rejectedPosts = listings.filter((row) => row.status === "REJECTED");
  const tabPosts = postTab === "accepted" ? acceptedPosts : rejectedPosts;
  const initials = person.fullName
    .split(" ")
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
  const joined = person.createdAt
    ? new Date(person.createdAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })
    : "—";
  const lastSeen = person.lastSeenAt
    ? new Date(person.lastSeenAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })
    : "—";

  return (
    <div>
      <button
        type="button"
        onClick={() => {
          if (window.history.length > 1) router.back();
          else router.push(backHref);
        }}
        className="mb-4 inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-900"
      >
        <ArrowLeft className="h-4 w-4" />
        {backLabel}
      </button>

      <AdminHeader
        title={person.fullName}
        action={canManage ? <VendorActions user={person} busy={busy} onStatus={setStatus} /> : undefined}
      />

      {canManage && person.role === "DRIVER" ? (
        <AdminCard className="mb-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-slate-900">Driver verification</p>
              <p className="mt-1 text-xs text-slate-500">
                Verification is independent of the driver's account status.
              </p>
              <p className="mt-2 text-sm font-semibold">
                Current status: {person.verificationStatus || "PENDING"}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy || person.verificationStatus === "VERIFIED"}
                onClick={() => void setDriverVerification("VERIFIED")}
                className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
              >
                Approve driver
              </button>
              <button
                type="button"
                disabled={busy || person.verificationStatus === "REJECTED"}
                onClick={() => void setDriverVerification("REJECTED")}
                className="rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
              >
                Reject driver
              </button>
              <button
                type="button"
                disabled={busy || person.verificationStatus === "PENDING"}
                onClick={() => void setDriverVerification("PENDING")}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 disabled:opacity-50"
              >
                Reset pending
              </button>
            </div>
          </div>
        </AdminCard>
      ) : null}
      {note ? <p className="mb-3 text-xs font-medium text-emerald-700">{note}</p> : null}

      <AdminCard className="mb-6 overflow-hidden p-0">
        <div>
          <table className="admin-table min-w-full text-left text-sm">
            <thead className="bg-emerald-50/60 text-[11px] font-semibold uppercase tracking-wide text-emerald-800">
              <tr>
                <th className="px-5 py-3">Name</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Mobile</th>
                <th className="px-4 py-3">Email</th>
                <th className="px-4 py-3">Business</th>
                <th className="px-4 py-3">Joined</th>
                <th className="px-4 py-3">Last seen</th>
                <th className="px-4 py-3">Listings</th>
              </tr>
            </thead>
            <tbody>
              <tr className="bg-white">
                <td data-label="Name" className="whitespace-nowrap px-5 py-3.5">
                  <div className="flex items-center gap-3">
                    <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-xs font-semibold text-emerald-700">
                      {initials}
                    </span>
                    <div>
                      <p className="font-medium text-slate-900">{person.fullName}</p>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <StatusPill value={person.status} />
                        {person.partnerType ? <StatusPill value={person.partnerType} /> : null}
                        {person.isOnline ? <StatusPill value="ONLINE" /> : null}
                      </div>
                    </div>
                  </div>
                </td>
                <td data-label="Role" className="whitespace-nowrap px-4 py-3.5 text-slate-700">{person.role.replaceAll("_", " ")}</td>
                <td data-label="Mobile" className="whitespace-nowrap px-4 py-3.5 text-slate-700">{person.phone || "—"}</td>
                <td data-label="Email" className="max-w-[12rem] truncate px-4 py-3.5 text-slate-700 max-md:max-w-none max-md:whitespace-normal">{publicEmail(person.email) || "—"}</td>
                <td data-label="Business" className="max-w-[10rem] truncate px-4 py-3.5 text-slate-700 max-md:max-w-none max-md:whitespace-normal">{person.businessName || "—"}</td>
                <td data-label="Joined" className="whitespace-nowrap px-4 py-3.5 text-slate-700">{joined}</td>
                <td data-label="Last seen" className="whitespace-nowrap px-4 py-3.5 text-slate-700">{lastSeen}</td>
                <td data-label="Listings" className="px-4 py-3.5 text-slate-700">
                  <p>{listings.length}</p>
                  <p className="mt-0.5 flex flex-wrap gap-x-2 text-[11px] text-slate-400">
                    <span>{pendingPosts.length} pending</span>
                    <span>{acceptedPosts.length} accepted</span>
                    <span>{rejectedPosts.length} rejected</span>
                  </p>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </AdminCard>

      {canManage && person.role !== "CUSTOMER" && person.status === "ACTIVE" ? (
        <AdminCard className="mb-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-emerald-800">Vendor credits</p>
              <p className="mt-1 text-2xl font-semibold text-slate-900">{person.creditPoints ?? 0} points</p>
              <p className="mt-1 text-xs text-slate-500">Use the same field to add credits or set the exact balance.</p>
            </div>
            <form
              className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row"
              onSubmit={(event) => {
                event.preventDefault();
                void addCredits();
              }}
            >
              <input
                inputMode="numeric"
                value={creditAmount}
                onChange={(event) => {
                  setCreditAmount(event.target.value.replace(/\D/g, "").slice(0, 7));
                  setCreditError("");
                }}
                aria-label="Credits to add or set"
                placeholder="Add amount / new balance"
                className="h-10 rounded-lg border border-emerald-100 px-3 text-sm outline-none focus:ring-2 focus:ring-emerald-200"
              />
              <button
                type="button"
                disabled={busyCredits || !creditAmount}
                onClick={() => void addCredits()}
                className="h-10 rounded-lg bg-emerald-600 px-4 text-sm font-semibold text-white disabled:opacity-60"
              >
                {busyCredits ? "Saving…" : "Add credits"}
              </button>
              <button
                type="button"
                disabled={busyCredits || creditAmount === ""}
                onClick={() => void setCredits()}
                className="h-10 rounded-lg border border-emerald-200 px-4 text-sm font-semibold text-emerald-800 disabled:opacity-60"
              >
                Set balance
              </button>
            </form>
          </div>
          {creditError ? <p className="mt-3 text-sm text-rose-600">{creditError}</p> : null}
        </AdminCard>
      ) : null}

      {listings.length === 0 ? (
        <>
          <h2 className="mb-2.5 mt-1">
            <span className="inline-flex rounded-full bg-emerald-50 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-700">
              Submitted posts
            </span>
          </h2>
          <AdminCard>
            <EmptyState>No posts submitted yet.</EmptyState>
          </AdminCard>
        </>
      ) : (
        <>
          {pendingPosts.length ? (
            <PostGroup
              title="Pending posts"
              listings={pendingPosts}
              busyListing={busyListing}
              highlightListingId={highlightListingId}
              onReview={reviewListing}
            />
          ) : null}
          <div className="mb-3 mt-1 flex gap-1.5">
            <PostTab
              active={postTab === "accepted"}
              count={acceptedPosts.length}
              onClick={() => setPostTab("accepted")}
            >
              Accepted
            </PostTab>
            <PostTab
              active={postTab === "rejected"}
              count={rejectedPosts.length}
              onClick={() => setPostTab("rejected")}
            >
              Rejected
            </PostTab>
          </div>
          <PostGroup
            title={postTab === "accepted" ? "Accepted posts" : "Rejected posts"}
            listings={tabPosts}
            hideTitle
            busyListing={busyListing}
            highlightListingId={highlightListingId}
            onReview={reviewListing}
          />
        </>
      )}
    </div>
  );
}

function PostTab({
  active,
  count,
  onClick,
  children,
}: {
  active: boolean;
  count: number;
  onClick: () => void;
  children: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold ${
        active ? "bg-emerald-600 text-white" : "bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
      }`}
    >
      {children}
      <span className={`tabular-nums ${active ? "text-white/80" : "text-emerald-700"}`}>{count}</span>
    </button>
  );
}

function PostGroup({
  title,
  listings,
  hideTitle,
  busyListing,
  highlightListingId,
  onReview,
}: {
  title: string;
  listings: AdminListing[];
  hideTitle?: boolean;
  busyListing: string;
  highlightListingId?: string;
  onReview: (id: string, action: "accept" | "reject") => void;
}) {
  return (
    <div className="mb-6">
      {hideTitle ? null : (
        <h2 className="mb-2.5 mt-1">
          <span className="inline-flex rounded-full bg-emerald-50 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-700">
            {title}
          </span>
        </h2>
      )}
      {listings.length === 0 ? (
        <AdminCard>
          <EmptyState>No {title.toLowerCase()}.</EmptyState>
        </AdminCard>
      ) : (
        <div className="space-y-4">
          {listings.map((listing) => (
            <div
              key={listing.id}
              id={`vendor-listing-${listing.id}`}
              className={highlightListingId === listing.id ? "rounded-2xl ring-2 ring-emerald-500 ring-offset-2" : ""}
            >
            <AdminCard className="p-3 sm:p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:gap-4">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 text-base font-semibold text-slate-900">
                    {listing.title}
                    <StatusPill value={listing.status} />
                    {listing.priceLabel ? <span className="text-sm font-semibold text-emerald-700">{listing.priceLabel}</span> : null}
                  </p>
                  <p className="mt-1 break-words text-sm text-slate-500">
                    {[listing.category, listing.location, listing.mobileNumber].filter(Boolean).join(" · ")}
                  </p>
                  <div className="mt-2">
                    <OrderPills orders={listing.orders} />
                  </div>
                </div>
                <ListingReviewActions
                  status={listing.status}
                  busy={busyListing === listing.id}
                  onAccept={() => onReview(listing.id, "accept")}
                  onReject={() => onReview(listing.id, "reject")}
                />
              </div>
              <AdminListingFields listing={listing} />
            </AdminCard>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
