"use client";

import { AppShell } from "@/shared/ui/app-shell";
import { RegisterServiceWorker } from "@/features/public-site/components/register-sw";
import { VendorOrderAlert } from "@/features/vendors/my-orders/vendor-order-alert";
import { VendorOrderPush } from "@/features/vendors/my-orders/vendor-order-push";

export function DriverClientLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <RegisterServiceWorker />
      <VendorOrderPush />
      <AppShell role="DRIVER" title="Driver" nav={[{ href: "/driver", label: "Jobs" }]}>
        {children}
      </AppShell>
      <VendorOrderAlert />
    </>
  );
}
