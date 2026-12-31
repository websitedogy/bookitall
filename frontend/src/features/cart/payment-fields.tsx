"use client";

import { useState } from "react";
import { Check, Copy, Smartphone } from "lucide-react";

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

export function buildUpiDeepLink(amount: number, note = "Book It All booking") {
  const params = new URLSearchParams({
    pa: UPI_PAYEE_ID,
    pn: UPI_PAYEE_NAME,
    cu: "INR",
    tn: note.slice(0, 60),
  });
  if (Number.isFinite(amount) && amount > 0) {
    params.set("am", amount.toFixed(2));
  }
  return `upi://pay?${params.toString()}`;
}

export type PaymentDraft = {
  method: PayMethod;
  utr: string;
};

export const emptyPayment = (method: PayMethod = "CASH"): PaymentDraft => ({
  method,
  utr: "",
});

export function paymentPayload(draft: PaymentDraft) {
  if (draft.method === "UPI") {
    return {
      method: draft.method,
      utr: draft.utr.replace(/\D/g, "").slice(0, 12),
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
    const utr = draft.utr.replace(/\D/g, "");
    if (!/^\d{12}$/.test(utr)) {
      return "Enter the 12-digit UPI UTR / transaction ID after paying.";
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

  if (draft.method === "CASH") {
    return (
      <p className="mt-4 rounded-2xl bg-[var(--background-blue)] px-3 py-3 text-sm text-[var(--text-muted)]">
        Cash on delivery — pay cash after the service. No online payment is collected now.
      </p>
    );
  }

  if (draft.method === "UPI") {
    const upiHref = buildUpiDeepLink(amount, note);
    const amountLabel = Number.isFinite(amount) && amount > 0 ? `₹${amount.toLocaleString("en-IN", { maximumFractionDigits: 2 })}` : "";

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
            Scan the QR or tap Open UPI App to pay
          </p>
        </div>

        <div className="mx-auto w-full max-w-[220px] overflow-hidden rounded-2xl bg-black p-2 shadow-sm">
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

        <a
          href={upiHref}
          className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-[#5f259f] px-4 text-sm font-semibold text-white hover:bg-[#4e1d85]"
        >
          <Smartphone className="h-4 w-4" aria-hidden />
          {amountLabel ? `Open UPI App · ${amountLabel}` : "Open UPI App"}
        </a>

        <label className="block">
          <span className="text-xs font-semibold text-slate-800">
            12-digit UTR / Transaction ID <span className="text-red-500">*</span>
          </span>
          <input
            type="text"
            inputMode="numeric"
            maxLength={12}
            value={draft.utr}
            onChange={(event) =>
              onChange?.({ utr: event.target.value.replace(/\D/g, "").slice(0, 12) })
            }
            placeholder="e.g. 412345678901"
            className="mt-1.5 h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 font-mono text-sm tracking-wider text-slate-900 outline-none placeholder:font-sans placeholder:tracking-normal placeholder:text-slate-400 focus:border-[#5f259f] focus:ring-2 focus:ring-[#e8d9ff]"
          />
          <span className="mt-1 block text-[11px] leading-snug text-slate-500">
            After paying in PhonePe / GPay / Paytm, copy the 12-digit UTR number from the receipt and paste it here. Your payment stays <strong>Pending</strong> until Admin verifies and confirms your booking.
          </span>
        </label>
      </div>
    );
  }

  return null;
}
