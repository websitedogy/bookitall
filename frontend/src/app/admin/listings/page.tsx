"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { api } from "@/shared/lib/api";
import { useAdminAuth } from "@/features/auth/store";
import { AdminCard, AdminHeader } from "@/features/admin/admin-shell";
import { CompactPager, EmptyState, ListingReviewActions, OrderStatGrid, sumOrderCounts } from "@/features/admin/admin-ui";
import { AdminListingCard } from "@/features/admin/listing-detail-card";
import { qs, rowLimit, useAdminList } from "@/features/admin/use-admin-list";
import type { AdminListing } from "@/features/admin/types";
import { SERVICE_NAV } from "@/features/home/service-nav";

const STATUS_TABS = [
  { id: "PENDING", label: "Pending" },
  { id: "ACCEPTED", label: "Accepted" },
  { id: "REJECTED", label: "Rejected" },
  { id: "all", label: "All" },
];

export default function AdminListingsPage() {
  const router = useRouter();
  const token = useAdminAuth((s) => s.accessToken);
  const search = useSearchParams();
  const category = search.get("category") || "all";
  const owner = search.get("owner") || undefined;
  const highlightListingId = search.get("listingId") || undefined;
  const status = search.get("status") || (highlightListingId ? "all" : owner === "active" ? "ACCEPTED" : category === "all" ? "PENDING" : "all");
  const [busyId, setBusyId] = useState("");
  const [actionError, setActionError] = useState("");
  const [page, setPage] = useState(1);
  const [rowsKey, setRowsKey] = useState("50");
  const limit = rowLimit(rowsKey);
  const path = `/admin/listings${qs({
    status: status === "all" ? undefined : status,
    category: category === "all" ? undefined : category,
    owner,
  })}`;
  const { rows, loading, error, reload } = useAdminList<AdminListing>(path);

  useEffect(() => {
    setPage(1);
    setActionError("");
  }, [status, category, owner, rowsKey]);

  useEffect(() => {
    if (!highlightListingId || !rows.length) return;
    const index = rows.findIndex((row) => row.id === highlightListingId);
    if (index < 0) return;
    const targetPage = Math.floor(index / limit) + 1;
    if (page !== targetPage) {
      setPage(targetPage);
      return;
    }
    const timer = window.setTimeout(() => {
      document
        .getElementById(`listing-row-${highlightListingId}`)
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 120);
    return () => window.clearTimeout(timer);
  }, [highlightListingId, rows, limit, page]);

  async function act(id: string, action: "accept" | "reject") {
    if (!token) return;
    setBusyId(id);
    setActionError("");
    try {
      await api(`/admin/listings/${id}/${action}`, { method: "PATCH", token });
      await reload(true);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not update listing.");
    } finally {
      setBusyId("");
    }
  }

  const catName = SERVICE_NAV.find((s) => s.id === category)?.name;
  const paged = useMemo(() => rows.slice((page - 1) * limit, page * limit), [rows, page, limit]);
  const orderCounts = useMemo(() => sumOrderCounts(rows), [rows]);
  const categoryFilter = category !== "all" ? category : undefined;
  const nameLabel = category === "hotels" ? "Hotel name" : category === "tours" ? "Tour name" : "Name";
  const mobileLabel = category === "hotels" ? "Hotel mobile no" : "Mobile no";
  const ownerLabel = category === "hotels" ? "Hotel owner" : "Owner";
  const pageTitle = status === "REJECTED" ? "Rejected posts" : catName ? `${catName} posts` : "Pending posts";

  return (
    <div>
      <AdminHeader
        title={pageTitle}
        extra={
          <div className="flex flex-wrap gap-1.5">
            {STATUS_TABS.map((tab) => {
              const active = status === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    const next = qs({
                      category: category === "all" ? undefined : category,
                      status: tab.id,
                      owner: tab.id === "ACCEPTED" ? owner : undefined,
                    });
                    router.replace(`/admin/listings${next}`);
                  }}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                    active ? "bg-emerald-600 text-white" : "bg-white text-slate-600 ring-1 ring-emerald-100 hover:bg-emerald-50"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        }
      />
      <div className="mb-2.5">
        <OrderStatGrid counts={orderCounts} category={categoryFilter} />
      </div>
      {actionError && (
        <div className="mb-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm font-medium text-rose-700">
          {actionError}
        </div>
      )}
      <AdminCard className="overflow-hidden p-0">
        {loading ? (
          <EmptyState>Loading…</EmptyState>
        ) : error ? (
          <EmptyState>{error}</EmptyState>
        ) : rows.length === 0 ? (
          <EmptyState>No listings in this list.</EmptyState>
        ) : (
          <div>
            <div>
              <table className="admin-table w-full text-left text-sm">
                <thead className="bg-emerald-50/60 text-[10px] font-semibold uppercase tracking-wide text-emerald-800">
                  <tr>
                    <th className="w-12 whitespace-nowrap px-3 py-2">S.no</th>
                    <th className="w-14 whitespace-nowrap px-3 py-2">Photo</th>
                    <th className="whitespace-nowrap px-3 py-2">{nameLabel}</th>
                    <th className="whitespace-nowrap px-3 py-2">{mobileLabel}</th>
                    <th className="whitespace-nowrap px-3 py-2">{ownerLabel}</th>
                    <th className="whitespace-nowrap px-3 py-2">Details</th>
                    <th className="whitespace-nowrap px-3 py-2">Orders report</th>
                    <th className="whitespace-nowrap px-3 py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {paged.map((row, index) => (
                    <AdminListingCard
                      key={row.id}
                      sno={(page - 1) * limit + index + 1}
                      listing={row}
                      category={categoryFilter}
                      defaultOpen={row.id === highlightListingId}
                      highlighted={row.id === highlightListingId}
                      actions={
                        <ListingReviewActions
                          status={row.status}
                          busy={busyId === row.id}
                          onAccept={() => void act(row.id, "accept")}
                          onReject={() => void act(row.id, "reject")}
                        />
                      }
                    />
                  ))}
                </tbody>
              </table>
            </div>
            <CompactPager page={page} total={rows.length} limit={limit} rows={rowsKey} onPage={setPage} onRows={setRowsKey} />
          </div>
        )}
      </AdminCard>
    </div>
  );
}
