// POST /functions/v1/verify-order
// Body: { reference }
// Called by the shop when Paystack sends the customer back. Asks Paystack
// for the transaction's real status (never trusts the redirect alone),
// records it, and returns the order summary.

import { corsHeaders, json } from "../_shared/http.ts";
import { adminClient, settleTransaction, verifyTransaction } from "../_shared/clients.ts";

const REFERENCE = /^AM-[A-Z0-9]{6,20}$/;

export async function handler(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const body = await req.json().catch(() => null);
  const reference = typeof body?.reference === "string" ? body.reference.trim() : "";
  if (!REFERENCE.test(reference)) return json({ error: "Invalid order reference." }, 400);

  const db = adminClient();
  try {
    const { data: order, error } = await db
      .from("orders")
      .select("reference, status, email, total, currency")
      .eq("reference", reference)
      .maybeSingle();
    if (error) throw error;
    if (!order) return json({ error: "Order not found." }, 404);

    let status = order.status;
    if (status === "pending") {
      const { data: tx } = await verifyTransaction(reference);
      status = await settleTransaction(db, tx);
    }

    return json({ reference, status, email: order.email, total: Number(order.total), currency: order.currency });
  } catch (e) {
    console.error("verify-order failed:", e);
    return json({ error: "We couldn't check your payment yet. Please refresh in a moment." }, 502);
  }
}

if (import.meta.main) Deno.serve(handler);
