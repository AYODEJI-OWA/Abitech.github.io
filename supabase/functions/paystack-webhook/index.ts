// POST /functions/v1/paystack-webhook
// Paystack calls this when a charge succeeds, even if the customer closes
// the tab before returning to the shop. Requests are authenticated by the
// x-paystack-signature header (HMAC-SHA512 of the raw body with your
// Paystack secret key).

import { requireEnv } from "../_shared/http.ts";
import { adminClient, settleTransaction, verifyTransaction } from "../_shared/clients.ts";

const encoder = new TextEncoder();

export async function hmacSha512Hex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-512" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(message));
  return Array.from(new Uint8Array(sig), b => b.toString(16).padStart(2, "0")).join("");
}

export function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function handler(req: Request): Promise<Response> {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });

  const raw = await req.text();
  const signature = (req.headers.get("x-paystack-signature") ?? "").toLowerCase();
  const expected = await hmacSha512Hex(requireEnv("PAYSTACK_SECRET_KEY"), raw);
  if (!timingSafeEqual(signature, expected)) return new Response("Invalid signature", { status: 401 });

  let event;
  try { event = JSON.parse(raw); } catch { return new Response("Bad JSON", { status: 400 }); }

  // Only shop orders (AM- references) on charge events are handled; anything
  // else is acknowledged so Paystack stops retrying.
  const reference = event?.data?.reference;
  if (event?.event !== "charge.success" || typeof reference !== "string" || !reference.startsWith("AM-")) {
    return new Response("ignored", { status: 200 });
  }

  try {
    // Re-check with Paystack rather than trusting the event body's amount.
    const { data: tx } = await verifyTransaction(reference);
    const status = await settleTransaction(adminClient(), tx);
    console.log(`webhook ${reference}: ${status}`);
    return new Response("ok", { status: 200 });
  } catch (e) {
    console.error("paystack-webhook failed:", e);
    return new Response("error", { status: 500 }); // Paystack will retry
  }
}

if (import.meta.main) Deno.serve(handler);
