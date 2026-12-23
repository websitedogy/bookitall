"use client";

import { AppShell } from "@/shared/ui/app-shell";
import { RegisterServiceWorker } from "@/features/public-site/components/register-sw";
import { VendorOrderAlert } from "@/features/vendors/my-orders/vendor-order-alert";
import { VendorOrderPush } from "@/features/vendors/my-orders/vendor-order-push";

export function TechnicianClientLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <RegisterServiceWorker />
      <VendorOrderPush />
      <AppShell role="TECHNICIAN" title="Technician" nav={[{ href: "/technician", label: "Jobs" }]}>
        {children}
      </AppShell>
      <VendorOrderAlert />
    </>
  );
}
