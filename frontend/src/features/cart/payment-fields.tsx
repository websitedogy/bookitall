"use client";

export const PAY_METHODS = ["CASH"] as const;
export type PayMethod = (typeof PAY_METHODS)[number];

export type PaymentDraft = {
  method: PayMethod;
};

export const emptyPayment = (method: PayMethod = "CASH"): PaymentDraft => ({
  method,
});

export function paymentPayload(draft: PaymentDraft) {
  return { method: draft.method };
}

export function validatePaymentDraft(_draft?: PaymentDraft, _walletBalance = 0, _amount = 0): string | null {
  return null;
}

export function PaymentFields({
  draft,
}: {
  draft: PaymentDraft;
  onChange?: (patch: Partial<PaymentDraft>) => void;
}) {
  if (draft.method === "CASH") {
    return (
      <p className="mt-4 rounded-2xl bg-[var(--background-blue)] px-3 py-3 text-sm text-[var(--text-muted)]">
        Cash on delivery — pay cash after the service. No online payment is collected now.
      </p>
    );
  }

  return null;
}
