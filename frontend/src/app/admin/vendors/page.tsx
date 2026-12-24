"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { AdminPeoplePanel } from "@/features/admin/people-panel";

const BUCKETS = [
  { id: "pending", label: "Pending" },
  { id: "active", label: "Active" },
  { id: "registered", label: "All vendors" },
  { id: "low-credits", label: "Low credits" },
  { id: "rejected", label: "Disabled" },
  { id: "blocked", label: "Blocked" },
];

export default function AdminVendorsPage() {
  const router = useRouter();
  const search = useSearchParams();
  const bucket = search.get("bucket") || "pending";
  const label = BUCKETS.find((b) => b.id === bucket)?.label ?? "Vendors";

  return (
    <AdminPeoplePanel
      title={bucket === "registered" ? "All vendors" : `${label} vendors`}
      bucket={bucket}
      empty={`No ${label.toLowerCase()} vendors.`}
      tabs={{
        value: bucket,
        items: BUCKETS,
        onChange: (id) => router.replace(`/admin/vendors?bucket=${id}`),
      }}
    />
  );
}
