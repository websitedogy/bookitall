"use client";

import { FormEvent, useState } from "react";
import { api } from "@/shared/lib/api";
import { AdminCard, AdminHeader } from "@/features/admin/admin-shell";
import { CompactPager, EmptyState, RowActions, StatusPill } from "@/features/admin/admin-ui";
import { SuperOnly } from "@/features/admin/super-only";
import { rowLimit, useAdminList } from "@/features/admin/use-admin-list";
import type { AdminUser } from "@/features/admin/types";
import { publicEmail } from "@/shared/lib/email";

type PermissionGroup = {
  title: string;
  items: { key: string; label: string }[];
};

const permissionGroups: PermissionGroup[] = [
  { title: "Dashboard", items: [{ key: "dashboard.view", label: "View dashboard" }] },
  {
    title: "Users",
    items: [
      { key: "users.view", label: "View users list" },
      { key: "users.view_details", label: "View user details and reports" },
      { key: "users.change_status", label: "Change user status" },
    ],
  },
  {
    title: "Bookings",
    items: [
      { key: "bookings.view", label: "View bookings" },
      { key: "bookings.update_status", label: "Update booking status" },
    ],
  },
  {
    title: "Listings",
    items: [
      { key: "listings.view", label: "View listings" },
      { key: "listings.approve", label: "Approve listings" },
      { key: "listings.reject", label: "Reject listings" },
    ],
  },
  {
    title: "Support",
    items: [
      { key: "support.view", label: "View support tickets" },
      { key: "support.reply", label: "Reply to tickets" },
      { key: "support.update", label: "Update tickets" },
    ],
  },
  {
    title: "Payments",
    items: [
      { key: "payments.view", label: "View payments" },
      { key: "payments.confirm", label: "Confirm payments" },
    ],
  },
  {
    title: "Payouts",
    items: [
      { key: "payouts.view", label: "View payouts" },
      { key: "payouts.process", label: "Process payouts" },
    ],
  },
  {
    title: "Platform Services",
    items: [
      { key: "services.view", label: "View services" },
      { key: "services.manage", label: "Manage services" },
    ],
  },
  {
    title: "Banners",
    items: [
      { key: "banners.view", label: "View banners" },
      { key: "banners.manage", label: "Manage banners" },
    ],
  },
  {
    title: "Special Schedules",
    items: [
      { key: "schedules.view", label: "View schedules" },
      { key: "schedules.manage", label: "Manage schedules" },
    ],
  },
];

export default function AdminStaffPage() {
  return (
    <SuperOnly>
      <StaffPanel />
    </SuperOnly>
  );
}

function StaffPanel() {
  const { rows, loading, error, reload, token } = useAdminList<AdminUser>("/admin/staff");
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState("");
  const [formError, setFormError] = useState("");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [page, setPage] = useState(1);
  const [rowsKey, setRowsKey] = useState("50");

  const [permissionTarget, setPermissionTarget] = useState<AdminUser | null>(null);
  const [permissionValues, setPermissionValues] = useState<Record<string, boolean>>({});
  const [availablePermissions, setAvailablePermissions] = useState<string[]>([]);
  const [permissionLoading, setPermissionLoading] = useState(false);
  const [permissionSaving, setPermissionSaving] = useState(false);
  const [permissionError, setPermissionError] = useState("");

  const limit = rowLimit(rowsKey);
  const paged = rows.slice((page - 1) * limit, page * limit);

  async function createStaff(event: FormEvent) {
    event.preventDefault();
    if (!token) return;
    setFormError("");
    setBusy("create");
    try {
      await api("/admin/staff", {
        method: "POST",
        token,
        body: JSON.stringify({ fullName, email, phone, password }),
      });
      setFullName("");
      setEmail("");
      setPhone("");
      setPassword("");
      setNote("Sub-editor added. All permissions are disabled by default.");
      await reload();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Could not add sub-editor");
    } finally {
      setBusy("");
    }
  }

  async function setStatus(id: string, status: "ACTIVE" | "SUSPENDED") {
    if (!token) return;
    setBusy(id);
    try {
      await api(`/admin/staff/${id}/status`, {
        method: "PATCH",
        token,
        body: JSON.stringify({ status }),
      });
      setNote(status === "ACTIVE" ? "Sub-editor enabled." : "Sub-editor disabled. They cannot sign in.");
      await reload();
    } finally {
      setBusy("");
    }
  }

  async function openPermissions(user: AdminUser) {
    if (!token) return;
    setPermissionTarget(user);
    setPermissionValues({});
    setAvailablePermissions([]);
    setPermissionError("");
    setPermissionLoading(true);

    try {
      const response = await api<{
        userId: string;
        permissions: Record<string, boolean>;
        availablePermissions: string[];
      }>(`/admin/staff/${user.id}/permissions`, { token });

      setPermissionValues(response.data?.permissions ?? {});
      setAvailablePermissions(response.data?.availablePermissions ?? []);
    } catch (err) {
      setPermissionError(err instanceof Error ? err.message : "Could not load permissions");
    } finally {
      setPermissionLoading(false);
    }
  }

  function togglePermission(key: string, checked: boolean) {
    setPermissionValues((current) => ({ ...current, [key]: checked }));
  }

  async function savePermissions() {
    if (!token || !permissionTarget) return;
    setPermissionSaving(true);
    setPermissionError("");

    const permissions = Object.fromEntries(
      Object.entries(permissionValues).filter(([, enabled]) => enabled === true),
    );

    try {
      await api(`/admin/staff/${permissionTarget.id}/permissions`, {
        method: "PATCH",
        token,
        body: JSON.stringify({ permissions }),
      });
      setNote(`Permissions saved for ${permissionTarget.fullName}.`);
      setPermissionTarget(null);
    } catch (err) {
      setPermissionError(err instanceof Error ? err.message : "Could not save permissions");
    } finally {
      setPermissionSaving(false);
    }
  }

  const enabledCount = Object.values(permissionValues).filter(Boolean).length;

  return (
    <div>
      <AdminHeader title="Sub editors" />

      <AdminCard className="mb-3">
        <h2 className="text-sm font-semibold text-slate-900">Add a sub-editor</h2>
        <form onSubmit={createStaff} className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="text-sm">
            Name
            <input required value={fullName} onChange={(e) => setFullName(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm" />
          </label>
          <label className="text-sm">
            Email
            <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm" />
          </label>
          <label className="text-sm">
            Mobile
            <input required value={phone} onChange={(e) => setPhone(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm" />
          </label>
          <label className="text-sm">
            Password
            <input required minLength={8} type="password" value={password} onChange={(e) => setPassword(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm" />
          </label>
          {formError ? <p className="sm:col-span-2 text-sm text-rose-700">{formError}</p> : null}
          <div className="sm:col-span-2">
            <button
              type="submit"
              disabled={busy === "create"}
              className="inline-flex h-10 items-center rounded-lg bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-60"
            >
              {busy === "create" ? "Adding…" : "Add sub-editor"}
            </button>
          </div>
        </form>
      </AdminCard>

      {note ? <p className="mb-2 text-xs font-medium text-emerald-700">{note}</p> : null}

      <AdminCard className="overflow-hidden p-0">
        {loading ? (
          <EmptyState>Loading…</EmptyState>
        ) : error ? (
          <EmptyState>{error}</EmptyState>
        ) : rows.length === 0 ? (
          <EmptyState>No sub-editors yet.</EmptyState>
        ) : (
          <div>
            <table className="admin-table w-full text-left text-sm">
              <thead className="bg-emerald-50/60 text-[10px] font-semibold uppercase tracking-wide text-emerald-800">
                <tr>
                  <th className="w-12 whitespace-nowrap px-3 py-2">S.no</th>
                  <th className="whitespace-nowrap px-3 py-2">Name</th>
                  <th className="whitespace-nowrap px-3 py-2">Contact</th>
                  <th className="whitespace-nowrap px-3 py-2">Status</th>
                  <th className="whitespace-nowrap px-3 py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paged.map((user, index) => (
                  <tr key={user.id}>
                    <td data-label="S.no" className="whitespace-nowrap px-3 py-2 text-xs tabular-nums text-slate-500">
                      {(page - 1) * limit + index + 1}
                    </td>
                    <td data-label="Name" className="whitespace-nowrap px-3 py-2 text-sm font-medium">
                      <button
                        type="button"
                        onClick={() => openPermissions(user)}
                        className="text-left font-semibold text-emerald-700 hover:text-emerald-900 hover:underline"
                      >
                        {user.fullName}
                      </button>
                      <p className="text-[10px] font-normal text-slate-400">Manage permissions</p>
                    </td>
                    <td data-label="Contact" className="whitespace-nowrap px-3 py-2 text-xs text-slate-600">
                      <p>{user.phone || "—"}</p>
                      {publicEmail(user.email) ? <p className="text-[11px] text-slate-400">{publicEmail(user.email)}</p> : null}
                    </td>
                    <td data-label="Status" className="whitespace-nowrap px-3 py-2">
                      <StatusPill value={user.status} />
                    </td>
                    <td data-label="Actions" className="whitespace-nowrap px-3 py-2 text-right">
                      <RowActions
                        items={
                          user.status !== "SUSPENDED"
                            ? [{ id: "disable", label: "Disable", disabled: busy === user.id, onClick: () => setStatus(user.id, "SUSPENDED"), tone: "danger" }]
                            : [{ id: "enable", label: "Enable", disabled: busy === user.id, onClick: () => setStatus(user.id, "ACTIVE"), tone: "primary" }]
                        }
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <CompactPager
              page={page}
              total={rows.length}
              limit={limit}
              rows={rowsKey}
              onPage={setPage}
              onRows={(value) => {
                setRowsKey(value);
                setPage(1);
              }}
            />
          </div>
        )}
      </AdminCard>

      {permissionTarget ? (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/60 p-3 sm:p-6"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !permissionSaving) setPermissionTarget(null);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="permission-title"
            className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
          >
            <div className="border-b border-slate-200 px-5 py-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 id="permission-title" className="text-lg font-bold text-slate-900">
                    Sub-editor permissions
                  </h2>
                  <p className="mt-1 text-sm text-slate-500">{permissionTarget.fullName}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setPermissionTarget(null)}
                  disabled={permissionSaving}
                  aria-label="Close permissions"
                  className="rounded-lg px-3 py-1 text-xl text-slate-500 hover:bg-slate-100 disabled:opacity-50"
                >
                  ×
                </button>
              </div>
              <p className="mt-3 text-xs text-slate-500">
                {enabledCount} permission{enabledCount === 1 ? "" : "s"} enabled. Unselected permissions will be denied.
              </p>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-5">
              {permissionLoading ? (
                <p className="py-8 text-center text-sm text-slate-500">Loading permissions…</p>
              ) : permissionError && availablePermissions.length === 0 ? (
                <p className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{permissionError}</p>
              ) : (
                <div className="grid gap-4 sm:grid-cols-2">
                  {permissionGroups.map((group) => {
                    const items = group.items.filter((item) => availablePermissions.includes(item.key));
                    if (!items.length) return null;

                    return (
                      <div key={group.title} className="rounded-xl border border-slate-200 p-4">
                        <h3 className="mb-3 text-sm font-semibold text-slate-900">{group.title}</h3>
                        <div className="space-y-3">
                          {items.map((item) => (
                            <label key={item.key} className="flex cursor-pointer items-start gap-2 text-sm text-slate-700">
                              <input
                                type="checkbox"
                                checked={permissionValues[item.key] === true}
                                onChange={(event) => togglePermission(item.key, event.target.checked)}
                                className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-emerald-600"
                              />
                              <span>{item.label}</span>
                            </label>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
              {permissionError && availablePermissions.length > 0 ? (
                <p className="mt-3 text-sm text-rose-700">{permissionError}</p>
              ) : null}
            </div>

            <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 px-5 py-4">
              <button
                type="button"
                onClick={() => setPermissionTarget(null)}
                disabled={permissionSaving}
                className="h-10 rounded-lg border border-slate-300 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={savePermissions}
                disabled={permissionLoading || permissionSaving || availablePermissions.length === 0}
                className="h-10 rounded-lg bg-emerald-600 px-5 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
              >
                {permissionSaving ? "Saving…" : "Save permissions"}
              </button>
            </div>
          </section>
        </div>
      ) : null}
    </div>
  );
}
