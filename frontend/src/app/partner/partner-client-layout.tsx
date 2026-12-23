"use client";

import { AppShell } from "@/shared/ui/app-shell";
import { MobileTabBar } from "@/features/public-site";
import { RegisterServiceWorker } from "@/features/public-site/components/register-sw";
import { VendorOrderAlert } from "@/features/vendors/my-orders/vendor-order-alert";
import { VendorOrderPush } from "@/features/vendors/my-orders/vendor-order-push";
import { usePathname } from "next/navigation";

const nav = [
  { href: "/partner", label: "Overview" },
  { href: "/partner/listings", label: "My Services" },
  { href: "/partner/bookings", label: "Bookings" },
  { href: "/partner/wallet", label: "Wallet" },
];

export function PartnerClientLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const pageNav = pathname === "/partner/listings" ? [] : nav;

  return (
    <>
      <RegisterServiceWorker />
      <VendorOrderPush />
      <AppShell role="PARTNER" title="Partner" nav={pageNav}>
        <div className="pb-24">{children}</div>
      </AppShell>
      <MobileTabBar />
      <VendorOrderAlert />
    </>
  );
}
