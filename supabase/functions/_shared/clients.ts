import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.45.4";
import { requireEnv } from "./http.ts";

// Service-role client: bypasses row level security. Server-side only.
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided to every Edge
// Function automatically.
export function adminClient(): SupabaseClient {
  return createClient(requireEnv("SUPABASE_URL"), requireEnv("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

const PAYSTACK_API = "https://api.paystack.co";

async function paystack<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${PAYSTACK_API}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${requireEnv("PAYSTACK_SECRET_KEY")}`,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || body.status === false) {
    throw new Error(`Paystack ${path} failed (${res.status}): ${body.message ?? "unknown error"}`);
  }
  return body as T;
}

export interface PaystackTransaction {
  status: string;      // "success", "failed", "abandoned", ...
  reference: string;
  amount: number;      // minor units
  currency: string;
  paid_at?: string;
  channel?: string;
  id?: number;
}

export function initializeTransaction(params: {
  email: string;
  amount: number;
  currency: string;
  reference: string;
  callback_url: string;
  metadata: Record<string, unknown>;
}) {
  return paystack<{ data: { authorization_url: string; access_code: string; reference: string } }>(
    "/transaction/initialize",
    { method: "POST", body: JSON.stringify(params) },
  );
}

export function verifyTransaction(reference: string) {
  return paystack<{ data: PaystackTransaction }>(`/transaction/verify/${encodeURIComponent(reference)}`);
}

// Keep only what's useful for support; drop card/customer details.
export function slimPayload(t: PaystackTransaction) {
  return {
    id: t.id, status: t.status, reference: t.reference, amount: t.amount,
    currency: t.currency, paid_at: t.paid_at, channel: t.channel,
  };
}

// Records Paystack's verdict on a transaction. Idempotent.
export async function settleTransaction(db: SupabaseClient, t: PaystackTransaction): Promise<string> {
  if (t.status === "success") {
    const { data, error } = await db.rpc("mark_order_paid", {
      p_reference: t.reference,
      p_amount: t.amount,
      p_payload: slimPayload(t),
    });
    if (error) throw error;
    return data as string;
  }
  if (t.status === "failed" || t.status === "abandoned" || t.status === "reversed") {
    const { error } = await db.rpc("mark_order_failed", { p_reference: t.reference, p_payload: slimPayload(t) });
    if (error) throw error;
  }
  const { data } = await db.from("orders").select("status").eq("reference", t.reference).maybeSingle();
  return data?.status ?? "not_found";
}
