"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { cn } from "@/shared/lib/cn";

const STACK_KEY = "bia-internal-navigation-stack";

export function FixedBackButton() {
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    try {
      const stack: string[] = JSON.parse(
        sessionStorage.getItem(STACK_KEY) || "[]"
      );
      if (stack[stack.length - 1] !== pathname) {
        stack.push(pathname);
        sessionStorage.setItem(STACK_KEY, JSON.stringify(stack.slice(-30)));
      }
    } catch {
      sessionStorage.setItem(STACK_KEY, JSON.stringify([pathname]));
    }
  }, [pathname]);

  if (
    pathname === "/" ||
    pathname.startsWith("/admin") ||
    pathname === "/vendors/services/jobs"
  ) return null;

  const nearFormOnDesktop = pathname.startsWith("/vendors/services");

  function goBack() {
    try {
      const stack: string[] = JSON.parse(
        sessionStorage.getItem(STACK_KEY) || "[]"
      );
      if (stack.length > 1) {
        stack.pop();
        const previous = stack[stack.length - 1];
        sessionStorage.setItem(STACK_KEY, JSON.stringify(stack));
        router.push(previous);
        return;
      }
    } catch {}
    router.push("/");
  }

  return (
    <button type="button" aria-label="Back" onClick={goBack}
      className={cn(
        "fixed left-2.5 top-[calc(env(safe-area-inset-top)+0.4rem)] z-[60] inline-flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border)] bg-white text-[var(--text)] shadow-md",
        nearFormOnDesktop ? "md:hidden" : "md:left-4 md:top-3",
      )}>
      <ArrowLeft className="h-4 w-4" strokeWidth={2.2} aria-hidden />
    </button>
  );
}
