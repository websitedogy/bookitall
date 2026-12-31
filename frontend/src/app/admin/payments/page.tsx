"use client";

import { useEffect, useState } from "react";
import { api } from "@/shared/lib/api";
import { inr } from "@/shared/lib/format";
import { mediaUrl } from "@/shared/lib/stable-image";
import { AdminCard, AdminHeader } from "@/features/admin/admin-shell";
import { CompactPager, EmptyState, RowActions, StatusPill } from "@/features/admin/admin-ui";
import { qs, rowLimit, useAdminList } from "@/features/admin/use-admin-list";
import { SuperOnly } from "@/features/admin/super-only";
import type { AdminPayment } from "@/features/admin/types";

export default function AdminPaymentsPage() {
  const [page, setPage] = useState(1);
  const [rowsKey, setRowsKey] = useState("50");
  const limit = rowLimit(rowsKey);
  const { rows, total, loading, error, reload, token } = useAdminList<AdminPayment>(
    `/admin/payments${qs({ status: "PENDING", page: String(page), limit: String(limit) })}`,
  );
  const [busy, setBusy] = useState("");
  const [previewSrc, setPreviewSrc] = useState("");

  useEffect(() => {
    setPage(1);
  }, [rowsKey]);

  async function confirm(id: string) {
    if (!token) return;
    setBusy(id);
    try {
      await api(`/admin/payments/${id}/confirm`, { method: "PATCH", token });
      await reload();
    } finally {
      setBusy("");
    }
  }

  return (
    <SuperOnly>
    <div>
      <AdminHeader title="Pending payments" />
      <AdminCard className="overflow-hidden p-0">
        {loading ? (
          <EmptyState>Loading…</EmptyState>
        ) : error ? (
          <EmptyState>{error}</EmptyState>
        ) : rows.length === 0 ? (
          <EmptyState>No pending payments.</EmptyState>
        ) : (
          <div>
            <div>
            <ul className="divide-y divide-slate-100">
              {rows.map((row, index) => (
                <li key={row.id} className="flex flex-col gap-2 px-3 py-3 sm:flex-row sm:items-center sm:gap-3 sm:px-4">
                  <span className="w-8 shrink-0 text-xs tabular-nums text-slate-500">{(page - 1) * limit + index + 1}</span>
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-1.5 text-sm font-medium">
                      {row.title}
                      <StatusPill value={row.status} />
                    </p>
                    <p className="break-words text-[11px] text-slate-500">
                      {[
                        row.bookingNumber,
                        row.method,
                        row.utr ? `UTR: ${row.utr}` : null,
                        row.customer ? `${row.customer.fullName} ${row.customer.phone}` : null,
                        row.reference,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                    {row.utr || row.proofUrl ? (
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        {row.proofUrl ? (
                          <button
                            type="button"
                            onClick={() => setPreviewSrc(mediaUrl(row.proofUrl!))}
                            className="inline-flex items-center gap-2 rounded-xl bg-purple-50 p-1 pr-2.5 text-[11px] font-semibold text-purple-800 ring-1 ring-purple-200 hover:bg-purple-100"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={mediaUrl(row.proofUrl)}
                              alt="Payment screenshot"
                              className="h-10 w-10 rounded-lg object-cover ring-1 ring-purple-200"
                            />
                            View screenshot
                          </button>
                        ) : null}
                        {row.utr ? (
                          <span className="inline-flex rounded-md bg-purple-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-purple-800 ring-1 ring-purple-200">
                            Ref: {row.utr}{row.payeeUpiId ? ` → ${row.payeeUpiId}` : ""}
                          </span>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                  <p className="shrink-0 text-sm font-semibold">{inr(row.amount)}</p>
                  <RowActions
                    items={[{ id: "confirm", label: "Confirm", disabled: busy === row.id, onClick: () => confirm(row.id), tone: "primary" }]}
                  />
                </li>
              ))}
            </ul>
            </div>
            <CompactPager page={page} total={total} limit={limit} rows={rowsKey} onPage={setPage} onRows={setRowsKey} />
          </div>
        )}
      </AdminCard>
      {previewSrc ? (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/85 p-4"
          onClick={() => setPreviewSrc("")}
        >
          <button
            type="button"
            onClick={() => setPreviewSrc("")}
            className="absolute right-4 top-4 rounded-full bg-white/15 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/25"
          >
            Close
          </button>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={previewSrc}
            alt="Payment screenshot"
            onClick={(event) => event.stopPropagation()}
            className="max-h-[90vh] max-w-[92vw] rounded-2xl bg-white object-contain shadow-2xl"
          />
        </div>
      ) : null}
    </div>
    </SuperOnly>
  );
}
