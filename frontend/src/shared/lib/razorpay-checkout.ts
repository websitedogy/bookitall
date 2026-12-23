export type RazorpayCheckoutResponse = {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
};

export type RazorpayOrder = {
  keyId: string;
  orderId: string;
  amount: number;
  currency: string;
};

type RazorpayOptions = {
  key: string;
  order_id: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  prefill: { name?: string; email?: string; contact?: string };
  handler: (response: RazorpayCheckoutResponse) => void;
  modal: { ondismiss: () => void };
};

type RazorpayCheckout = {
  open: () => void;
  on: (event: "payment.failed", handler: (response: { error?: { description?: string } }) => void) => void;
};

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayOptions) => RazorpayCheckout;
  }
}

let checkoutScript: Promise<void> | null = null;

function loadRazorpayCheckout() {
  if (window.Razorpay) return Promise.resolve();
  if (!checkoutScript) {
    checkoutScript = new Promise<void>((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://checkout.razorpay.com/v1/checkout.js";
      script.async = true;
      script.onload = () => (window.Razorpay ? resolve() : reject(new Error("Razorpay checkout did not load.")));
      script.onerror = () => reject(new Error("Could not load Razorpay checkout. Check your connection and try again."));
      document.head.appendChild(script);
    }).catch((error: unknown) => {
      checkoutScript = null;
      throw error;
    });
  }
  return checkoutScript;
}

export async function openRazorpayCheckout(
  order: RazorpayOrder,
  details: { name?: string; email?: string; phone?: string; description: string },
) {
  await loadRazorpayCheckout();
  const Razorpay = window.Razorpay;
  if (!Razorpay) throw new Error("Razorpay checkout is unavailable.");
  return new Promise<RazorpayCheckoutResponse>((resolve, reject) => {
    let settled = false;
    const checkout = new Razorpay({
      key: order.keyId,
      order_id: order.orderId,
      amount: order.amount,
      currency: order.currency,
      name: "Book It All",
      description: details.description,
      prefill: { name: details.name, email: details.email, contact: details.phone },
      handler: (response) => {
        if (settled) return;
        settled = true;
        resolve(response);
      },
      modal: {
        ondismiss: () => {
          if (settled) return;
          settled = true;
          reject(new Error("Payment was not completed."));
        },
      },
    });
    checkout.on("payment.failed", (response) => {
      if (settled) return;
      settled = true;
      reject(new Error(response.error?.description || "Payment failed. Please try again."));
    });
    checkout.open();
  });
}
