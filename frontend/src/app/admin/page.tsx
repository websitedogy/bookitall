"use client";

import { useEffect, useState } from "react";
import { api } from "@/shared/lib/api";
import { useAdminAuth, isSuperAdmin } from "@/features/auth/store";
import { AdminHeader } from "@/features/admin/admin-shell";
import { adminSectionStyle, DashBox, visibleAdminMenu } from "@/features/admin/admin-ui";
import type { DashboardCounts } from "@/features/admin/types";

const empty: DashboardCounts = {
  dailyVerified: { pendingUsers: 0, pendingVendors: 0, weeklyAmount: 0 },
  management: { users: 0, customers: 0, vendors: 0, pendingPayments: 0, pendingPayouts: 0, openTickets: 0, staff: 0 },
  vendors: { pending: 0, active: 0, rejected: 0, blocked: 0, pendingPosts: 0, rejectedPosts: 0, categories: [] },
  customers: { total: 0, bookings: 0, working: 0, worked: 0, scheduled: 0 },
  orders: { total: 0, pending: 0, approved: 0, rejected: 0, processing: 0 },
  services: { enabled: 0, total: 0 },
};

export default function AdminHomePage() {
  const token = useAdminAuth((s) => s.accessToken);
  const user = useAdminAuth((s) => s.user);
  const permissions = useAdminAuth((s) => s.permissions);
  const superAdmin = isSuperAdmin(user?.role);
  const [data, setData] = useState<DashboardCounts>(empty);
  const sections = visibleAdminMenu(superAdmin, permissions ?? []);

  useEffect(() => {
    if (!token) return;
    let live = true;
    async function load() {
      try {
        const r = await api<DashboardCounts>("/admin/dashboard", { token });
        if (live && r.data) setData(r.data);
      } catch {
        // keep last live counts
      }
    }
    void load();
    const timer = setInterval(() => void load(), 12000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [token]);

  return (
    <div>
      <AdminHeader title={`Welcome${user?.fullName ? `, ${user.fullName.split(" ")[0]}` : ""}`} />
      <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
        {sections.map((section) => {
          const wide = section.items.length >= 4 || section.id === "posts";
          const style = adminSectionStyle(section.id);
          return (
            <section
              key={section.id}
              className={`rounded-2xl border-t-4 bg-white p-3.5 shadow-sm ring-1 ${style.cardAccent} ${style.cardRing} ${wide ? "xl:col-span-2" : ""}`}
            >
              <div className="mb-3 flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                <h2
                  className={`inline-flex items-center gap-2 rounded-lg px-2.5 py-1 text-xs font-extrabold uppercase tracking-[0.12em] ring-1 ${style.cardHeader}`}
                >
                  <span className={`h-2 w-2 shrink-0 rounded-full ${style.cardDot}`} aria-hidden />
                  {section.label}
                </h2>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-[repeat(auto-fit,minmax(11rem,1fr))]">
                {section.items.map((item) => (
                  <DashBox
                    key={item.href}
                    href={item.href}
                    label={item.label}
                    count={item.count(data)}
                    icon={item.icon}
                    artId={item.artId}
                  />
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
