"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, Copy, ImagePlus, Smartphone, X } from "lucide-react";
import { authFetch } from "@/shared/lib/api";
import { compressUploadFile, uploadErrorMessage } from "@/features/vendors/services/compress-upload";

export const PAY_METHODS = ["CASH", "UPI"] as const;
export type PayMethod = (typeof PAY_METHODS)[number];

export const UPI_PAYEE_ID = "9848905979@ybl";
export const UPI_PAYEE_NAME = "NALLAMILLI RAMAKRISHNA";
export const UPI_QR_SRC = "/payments/phonepe-upi-qr.jpg";
export const UPI_ELIGIBLE_CATEGORIES = new Set([
  "hotels",
  "homestay",
  "homestays",
  "cabs",
  "public-transport",
]);

export function isUpiEligibleCategory(categoryId?: string | null) {
  if (!categoryId) return false;
  return UPI_ELIGIBLE_CATEGORIES.has(categoryId.trim().toLowerCase());
}

function upiQuery(amount: number, note: string) {
  const params = new URLSearchParams({
    pa: UPI_PAYEE_ID,
    pn: UPI_PAYEE_NAME,
    cu: "INR",
    tn: note.slice(0, 60),
  });
  if (Number.isFinite(amount) && amount > 0) {
    params.set("am", amount.toFixed(2));
  }
  return params.toString();
}

export function buildUpiDeepLink(amount: number, note = "Book It All booking") {
  return `upi://pay?${upiQuery(amount, note)}`;
}

export function buildUpiAppLinks(amount: number, note = "Book It All booking") {
  const query = upiQuery(amount, note);
  return [
    { id: "phonepe", label: "PhonePe", href: `phonepe://pay?${query}`, className: "bg-[#5f259f] text-white hover:bg-[#4e1d85]" },
    { id: "gpay", label: "GPay", href: `tez://upi/pay?${query}`, className: "bg-[#1a73e8] text-white hover:bg-[#1557b0]" },
    { id: "paytm", label: "Paytm", href: `paytmmp://pay?${query}`, className: "bg-[#00baf2] text-slate-950 hover:bg-[#00a2d4]" },
  ] as const;
}

export type PaymentDraft = {
  method: PayMethod;
  utr: string;
  proofFile?: File | null;
  proofUrl?: string;
};

export const emptyPayment = (method: PayMethod = "CASH"): PaymentDraft => ({
  method,
  utr: "",
  proofFile: null,
  proofUrl: "",
});

export async function uploadPaymentProof(file: File, token: string): Promise<string> {
  const compressed = await compressUploadFile(file);
  const body = new FormData();
  body.append("proof", compressed);
  const res = await authFetch("/bookings/upi-proof", { method: "POST", token, body });
  const json = (await res.json().catch(() => ({}))) as {
    message?: string | string[];
    data?: { proofUrl?: string };
  };
  if (!res.ok || !json.data?.proofUrl) {
    const raw = Array.isArray(json.message)
      ? json.message.join(", ")
      : json.message ?? "Could not upload payment screenshot.";
    throw new Error(uploadErrorMessage(res.status, raw));
  }
  return json.data.proofUrl;
}

export function paymentPayload(draft: PaymentDraft, uploadedProofUrl?: string) {
  if (draft.method === "UPI") {
    const utr = draft.utr.replace(/\s+/g, "").trim();
    const proofUrl = uploadedProofUrl || draft.proofUrl || "";
    return {
      method: draft.method,
      ...(utr ? { utr } : {}),
      ...(proofUrl ? { proofUrl } : {}),
    };
  }
  return { method: draft.method };
}

export function validatePaymentDraft(
  draft?: PaymentDraft,
  _walletBalance = 0,
  _amount = 0,
): string | null {
  if (!draft) return null;
  if (draft.method === "UPI") {
    const hasProof = Boolean(draft.proofFile || draft.proofUrl);
    const utr = draft.utr.replace(/\s+/g, "").trim();
    if (utr && !/^[a-z0-9_-]{6,40}$/i.test(utr)) {
      return "Enter a valid transaction ID / UTR, or leave it blank and upload the payment screenshot.";
    }
    if (!hasProof && !utr) {
      return "Upload the payment screenshot (or enter the transaction ID / UTR).";
    }
  }
  return null;
}

export function PaymentFields({
  draft,
  onChange,
  amount = 0,
  note = "Book It All booking",
}: {
  draft: PaymentDraft;
  onChange?: (patch: Partial<PaymentDraft>) => void;
  amount?: number;
  note?: string;
}) {
  const [copied, setCopied] = useState(false);
  const previewUrl = useMemo(
    () => (draft.proofFile ? URL.createObjectURL(draft.proofFile) : ""),
    [draft.proofFile],
  );

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  if (draft.method === "CASH") {
    return (
      <p className="mt-4 rounded-2xl bg-[var(--background-blue)] px-3 py-3 text-sm text-[var(--text-muted)]">
        Cash on delivery — pay cash after the service. No online payment is collected now.
      </p>
    );
  }

  if (draft.method === "UPI") {
    const appLinks = buildUpiAppLinks(amount, note);
    const genericHref = buildUpiDeepLink(amount, note);
    const amountLabel =
      Number.isFinite(amount) && amount > 0
        ? `₹${amount.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`
        : "";

    async function copyUpiId() {
      try {
        await navigator.clipboard.writeText(UPI_PAYEE_ID);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2000);
      } catch {
        setCopied(false);
      }
    }

    return (
      <div className="mt-4 space-y-4 rounded-2xl border border-[#e3d7f7] bg-[#faf7ff] p-4">
        <div className="text-center">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#5f259f]">
            PhonePe / UPI Payment
          </p>
          {amountLabel ? (
            <p className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
              {amountLabel}
            </p>
          ) : null}
          <p className="mt-0.5 text-xs font-medium text-slate-600">
            1. Pay using PhonePe, GPay, Paytm or scan QR · 2. Upload screenshot
          </p>
        </div>

        <div className="grid grid-cols-3 gap-2">
          {appLinks.map((app) => (
            <a
              key={app.id}
              href={app.href}
              className={`inline-flex h-10 items-center justify-center rounded-xl px-2 text-xs font-semibold shadow-sm transition ${app.className}`}
            >
              {app.label}
            </a>
          ))}
        </div>
        <a
          href={genericHref}
          className="flex items-center justify-center gap-1.5 text-xs font-semibold text-[#5f259f] underline-offset-2 hover:underline"
        >
          <Smartphone className="h-3.5 w-3.5" aria-hidden />
          Open another UPI app
        </a>

        <div className="mx-auto w-full max-w-[210px] overflow-hidden rounded-2xl bg-black p-2 shadow-sm">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={UPI_QR_SRC}
            alt={`PhonePe QR code for ${UPI_PAYEE_NAME} (${UPI_PAYEE_ID})`}
            className="h-auto w-full rounded-xl object-contain"
          />
        </div>

        <div className="rounded-xl bg-white px-3 py-2.5 ring-1 ring-slate-200">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
            Payee Name
          </p>
          <p className="text-sm font-semibold text-slate-900">{UPI_PAYEE_NAME}</p>
          <div className="mt-2 flex items-center justify-between gap-2 border-t border-slate-100 pt-2">
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                UPI ID
              </p>
              <p className="truncate font-mono text-sm font-semibold text-[#5f259f]">
                {UPI_PAYEE_ID}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void copyUpiId()}
              className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full bg-[#f3ebff] px-3 text-xs font-semibold text-[#5f259f] hover:bg-[#e8d9ff]"
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
        </div>

        <div>
          <span className="text-xs font-semibold text-slate-800">
            Upload Payment Screenshot <span className="text-[#5f259f]">(Recommended)</span>
          </span>
          {previewUrl ? (
            <div className="mt-1.5 flex items-center gap-3 rounded-xl bg-white p-2.5 ring-1 ring-emerald-300">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={previewUrl}
                alt="Payment screenshot preview"
                className="h-16 w-16 shrink-0 rounded-lg object-cover ring-1 ring-slate-200"
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-slate-900">
                  {draft.proofFile?.name || "Screenshot selected"}
                </p>
                <p className="mt-0.5 text-[11px] font-medium text-emerald-700">
                  Ready to submit
                </p>
              </div>
              <button
                type="button"
                aria-label="Remove screenshot"
                onClick={() => onChange?.({ proofFile: null, proofUrl: "" })}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600 hover:bg-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <label className="mt-1.5 flex cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-[#bfa3ec] bg-white px-4 py-4 text-sm font-semibold text-[#5f259f] transition hover:bg-[#f6f0ff]">
              <ImagePlus className="h-5 w-5" aria-hidden />
              <span>Upload payment screenshot</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(event) => {
                  const file = event.target.files?.[0] ?? null;
                  if (file) onChange?.({ proofFile: file, proofUrl: "" });
                  event.target.value = "";
                }}
              />
            </label>
          )}
        </div>

        <label className="block">
          <span className="text-xs font-semibold text-slate-700">
            Transaction ID / UTR <span className="font-normal text-slate-400">(optional)</span>
          </span>
          <input
            type="text"
            value={draft.utr}
            onChange={(event) =>
              onChange?.({ utr: event.target.value.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 40) })
            }
            placeholder="Optional — e.g. T261231... or 12-digit UTR"
            className="mt-1.5 h-10 w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-xs text-slate-900 outline-none placeholder:font-sans placeholder:text-slate-400 focus:border-[#5f259f] focus:ring-2 focus:ring-[#e8d9ff]"
          />
          <span className="mt-1 block text-[11px] leading-snug text-slate-500">
            Payment stays <strong>Pending</strong> until Admin verifies your screenshot/payment and confirms your booking.
          </span>
        </label>
      </div>
    );
  }

  return null;
}
