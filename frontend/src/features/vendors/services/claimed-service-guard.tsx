"use client";

import type { ReactNode } from "react";
import { useClaimedCategories } from "./use-claimed-categories";

export function ClaimedServiceGuard({ category, children }: { category: string; children: ReactNode }) {
  const { claimed, loading, signedIn } = useClaimedCategories();

  if (!signedIn || loading || !claimed.has(category)) return children;

  return (
    <>
      <div className="border-b border-emerald-200 bg-emerald-50 px-4 py-2 text-center text-xs font-medium text-emerald-900">
        You already have a listing in this category. Submit below to register another service.
      </div>
      {children}
    </>
  );
}
