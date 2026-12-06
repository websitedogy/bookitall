"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Check, MoreHorizontal, Plus, Share, X } from "lucide-react";

type DeferredPrompt = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

declare global {
  interface Window {
    __biaDeferredPrompt?: DeferredPrompt | null;
  }
}

const DISMISS_KEY = "bookitall-pwa-dismissed";
const REFERRAL_KEY = "bookitall-referral-code";

function alreadyInstalled() {
  if (typeof window === "undefined") return true;
  return window.matchMedia("(display-mode: standalone)").matches ||
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
}

function isIosDevice() {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

export function InstallAppPrompt() {
  const pathname = usePathname();
  const [promptEvent, setPromptEvent] = useState<DeferredPrompt | null>(null);
  const [open, setOpen] = useState(false);
  const [manualHint, setManualHint] = useState(false);
  const [ios, setIos] = useState(false);
  const [referredBy, setReferredBy] = useState("");

  useEffect(() => {
    let referral = "";
    try {
      const params = new URLSearchParams(window.location.search);
      const fromUrl = params.get("ref")?.trim();
      if (fromUrl) {
        referral = fromUrl;
        localStorage.setItem(REFERRAL_KEY, fromUrl);
        sessionStorage.removeItem(DISMISS_KEY);
      } else {
        referral = localStorage.getItem(REFERRAL_KEY) ?? "";
      }
    } catch {}
    if (referral) setReferredBy(referral);

    if (alreadyInstalled()) return;

    try {
      if (!referral && sessionStorage.getItem(DISMISS_KEY) === "1") return;
    } catch {}

    const iosDevice = isIosDevice();
    setIos(iosDevice);

    if (window.__biaDeferredPrompt) {
      setPromptEvent(window.__biaDeferredPrompt);
    }

    // Show the banner even when Android delays beforeinstallprompt.
    setOpen(true);

    const onPrompt = (event: Event) => {
      const next = event as DeferredPrompt;
      next.preventDefault();
      window.__biaDeferredPrompt = next;
      setPromptEvent(next);
      setOpen(true);
    };

    const onInstalled = () => {
      window.__biaDeferredPrompt = null;
      setPromptEvent(null);
      setOpen(false);
    };

    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);

    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (
    !open ||
    pathname.startsWith("/login") ||
    pathname.startsWith("/register") ||
    pathname.startsWith("/admin")
  ) return null;

  function dismiss() {
    try { sessionStorage.setItem(DISMISS_KEY, "1"); } catch {}
    setOpen(false);
    setManualHint(false);
  }

  async function install() {
    if (promptEvent) {
      try {
        await promptEvent.prompt();
        const choice = await promptEvent.userChoice;
        window.__biaDeferredPrompt = null;
        setPromptEvent(null);
        if (choice.outcome === "accepted") setOpen(false);
      } catch {
        setManualHint(true);
      }
      return;
    }
    setManualHint(true);
  }

  return (
    <div className="border-b border-white/20 bg-[#0f4f4a] text-white">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-3 px-3 py-2 md:px-8">
        <img src="/icons/icon-192.png" alt="Book It All"
          className="h-10 w-10 shrink-0 rounded-lg bg-white p-1 object-contain" />
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-semibold">Install Book It All</p>
          <p className="text-[11px] text-white/75">
            {referredBy
              ? `Invited via referral (${referredBy}) · Install the app to get started`
              : "Book hotels, tours, cabs and home services"}
          </p>
        </div>
        <button type="button" onClick={() => void install()}
          className="rounded-md bg-[var(--primary)] px-3 py-2 text-xs font-semibold text-white">
          {promptEvent ? "Install App" : "How to Install"}
        </button>
        <button type="button" onClick={dismiss} aria-label="Not now"
          className="flex h-8 w-8 items-center justify-center rounded-md text-white/80">
          <X className="h-4 w-4" />
        </button>

        {manualHint && (
          <div className="basis-full rounded-xl bg-white/10 p-3 text-xs">
            {ios ? (
              <>
                <p className="font-semibold">Install on iPhone (Safari)</p>
                <p className="mt-2 flex items-center gap-2">
                  <Share className="h-4 w-4" /> Tap Share
                </p>
                <p className="mt-2 flex items-center gap-2">
                  <MoreHorizontal className="h-4 w-4" /> Choose Add to Home Screen
                </p>
                <p className="mt-2 flex items-center gap-2">
                  <Plus className="h-4 w-4" /> Tap Add
                </p>
              </>
            ) : (
              <>
                <p className="font-semibold">Install on Android</p>
                <p className="mt-1">Open Chrome menu (⋮) and select Install app or Add to Home screen.</p>
              </>
            )}
            <p className="mt-2 flex items-center gap-1 text-white/70">
              <Check className="h-3.5 w-3.5" /> Book It All will appear on your Home Screen.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
