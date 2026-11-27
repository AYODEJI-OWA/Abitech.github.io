// POST /functions/v1/create-order
// Body: { items: [{ id, qty }], customer: { name, email, phone?, address, city, zip, country }, promo?: string }
// Re-prices the cart from the database (the browser's prices are never
// trusted), saves a pending order, and starts a Paystack transaction.
// Returns { reference, authorization_url, total }.

import { corsHeaders, json, requireEnv } from "../_shared/http.ts";
import { adminClient, initializeTransaction } from "../_shared/clients.ts";
import { priceOrder, toMajor, toMinor } from "../_shared/pricing.ts";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

class BadRequest extends Error {}

function text(value: unknown, field: string, { min = 1, max = 200, optional = false } = {}): string {
  const s = typeof value === "string" ? value.trim() : "";
  if (optional && s === "") return "";
  if (s.length < min || s.length > max) throw new BadRequest(`Please check the ${field} field.`);
  return s;
}

function parseBody(body: any) {
  if (!body || typeof body !== "object") throw new BadRequest("Invalid request.");
  const items = body.items;
  if (!Array.isArray(items) || items.length === 0 || items.length > 50) throw new BadRequest("Your cart is empty.");
  const merged = new Map<string, number>();
  for (const it of items) {
    const id = typeof it?.id === "string" ? it.id : "";
    const qty = Number(it?.qty);
    if (!id || !Number.isInteger(qty) || qty < 1 || qty > 99) throw new BadRequest("Invalid cart item.");
    merged.set(id, (merged.get(id) ?? 0) + qty);
  }
  const c = body.customer ?? {};
  const email = text(c.email, "email", { max: 254 }).toLowerCase();
  if (!EMAIL.test(email)) throw new BadRequest("Please enter a valid email address.");
  return {
    items: merged,
    promo: typeof body.promo === "string" ? body.promo.trim().toUpperCase().slice(0, 40) : "",
    customer: {
      name: text(c.name, "name", { min: 2, max: 120 }),
      email,
      phone: text(c.phone, "phone", { max: 40, optional: true }),
      address: {
        line: text(c.address, "address", { min: 4 }),
        city: text(c.city, "city", { min: 2, max: 100 }),
        zip: text(c.zip, "postal code", { min: 3, max: 20 }),
        country: text(c.country, "country", { min: 2, max: 100 }),
      },
    },
  };
}

function newReference(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(9));
  const rand = Array.from(bytes, b => b.toString(36).padStart(2, "0")).join("").slice(0, 14).toUpperCase();
  return `AM-${rand}`;
}

export async function handler(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  let input;
  try {
    input = parseBody(await req.json().catch(() => null));
  } catch (e) {
    if (e instanceof BadRequest) return json({ error: e.message }, 400);
    throw e;
  }

  const db = adminClient();
  try {
    const [{ data: settings, error: sErr }, { data: products, error: pErr }] = await Promise.all([
      db.from("store_settings").select("*").single(),
      db.from("products").select("id, name, price, stock, active").in("id", [...input.items.keys()]),
    ]);
    if (sErr) throw sErr;
    if (pErr) throw pErr;

    const byId = new Map(products!.map(p => [p.id, p]));
    const lines = [];
    for (const [id, qty] of input.items) {
      const p = byId.get(id);
      if (!p || !p.active) return json({ error: "An item in your cart is no longer available. Please remove it and try again." }, 409);
      if (p.stock < qty) {
        return json({ error: p.stock === 0 ? `${p.name} is sold out.` : `Only ${p.stock} of ${p.name} left in stock.` }, 409);
      }
      lines.push({ product_id: p.id, name: p.name, unitMinor: toMinor(p.price), quantity: qty });
    }

    let promoRate = 0;
    if (input.promo) {
      const { data: rate, error } = await db.rpc("check_promo", { p_code: input.promo });
      if (error) throw error;
      if (rate === null) return json({ error: "That promo code isn't valid." }, 400);
      promoRate = Number(rate);
    }

    const t = priceOrder(lines, settings, promoRate);
    const reference = newReference();

    const { data: order, error: oErr } = await db.from("orders").insert({
      reference,
      customer_name: input.customer.name,
      email: input.customer.email,
      phone: input.customer.phone || null,
      address: input.customer.address,
      currency: settings.currency,
      subtotal: toMajor(t.subtotal),
      discount: toMajor(t.discount),
      shipping: toMajor(t.shipping),
      tax: toMajor(t.tax),
      total: toMajor(t.total),
      promo_code: promoRate ? input.promo : null,
    }).select("id").single();
    if (oErr) throw oErr;

    const { error: iErr } = await db.from("order_items").insert(lines.map(l => ({
      order_id: order.id,
      product_id: l.product_id,
      name: l.name,
      unit_price: toMajor(l.unitMinor),
      quantity: l.quantity,
    })));
    if (iErr) {
      await db.from("orders").update({ status: "failed" }).eq("id", order.id);
      throw iErr;
    }

    const callback = new URL(requireEnv("SITE_URL"));
    let init;
    try {
      init = await initializeTransaction({
        email: input.customer.email,
        amount: t.total,
        currency: settings.currency,
        reference,
        callback_url: callback.toString(),
        metadata: { order_id: order.id, customer_name: input.customer.name },
      });
    } catch (e) {
      await db.from("orders").update({ status: "failed" }).eq("id", order.id);
      throw e;
    }

    return json({ reference, authorization_url: init.data.authorization_url, total: toMajor(t.total), currency: settings.currency });
  } catch (e) {
    console.error("create-order failed:", e);
    return json({ error: "We couldn't start your payment. Please try again in a moment." }, 500);
  }
}

if (import.meta.main) Deno.serve(handler);
