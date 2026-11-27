// Runs the real create-order and verify-order handlers with fetch() stubbed:
// Supabase's REST API is replaced by a small in-memory store, and Paystack
// by canned responses. Checks the server re-prices the cart, rejects bad
// input, and only marks an order paid when Paystack confirms the amount.
import { assert, assertEquals } from "jsr:@std/assert@1.0.13";

Deno.env.set("SUPABASE_URL", "http://supabase.test");
Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "service-role-test");
Deno.env.set("PAYSTACK_SECRET_KEY", "sk_test_dummy");
Deno.env.set("SITE_URL", "https://shop.test/shop/");

const { handler: createOrder } = await import("../create-order/index.ts");
const { handler: verifyOrder } = await import("../verify-order/index.ts");

type Row = Record<string, any>;
function freshDb() {
  return {
    settings: { currency: "NGN", free_shipping_over: "100000.00", shipping_fee: "3500.00", tax_rate: "0.0750" },
    products: [
      { id: "p3", name: "Echo Mini Speaker", price: "65000.00", stock: 40, active: true },
      { id: "p14", name: "Hydro Steel Bottle", price: "22000.00", stock: 2, active: true },
      { id: "p9", name: "Plant Pot", price: "24000.00", stock: 0, active: true },
      { id: "old", name: "Retired", price: "1000.00", stock: 5, active: false },
    ] as Row[],
    promos: { WELCOME10: 0.1 } as Record<string, number>,
    orders: [] as Row[],
    items: [] as Row[],
    paystackInit: [] as Row[],
    paystackTx: {} as Record<string, Row>,
    rpcCalls: [] as Row[],
  };
}
let db = freshDb();

const respond = (body: unknown, status = 200) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

globalThis.fetch = async (input: string | URL | Request, init?: RequestInit) => {
  const req = new Request(input, init);
  const url = new URL(req.url);
  const body = ["POST", "PATCH"].includes(req.method) ? await req.json() : null;
  const wantsObject = (req.headers.get("accept") ?? "").includes("vnd.pgrst.object");

  if (url.host === "api.paystack.co") {
    assertEquals(req.headers.get("authorization"), "Bearer sk_test_dummy");
    if (url.pathname === "/transaction/initialize") {
      db.paystackInit.push(body);
      return respond({ status: true, data: { authorization_url: `https://checkout.paystack.com/${body.reference}`, access_code: "x", reference: body.reference } });
    }
    const ref = decodeURIComponent(url.pathname.split("/").pop()!);
    return respond({ status: true, data: db.paystackTx[ref] ?? { status: "abandoned", reference: ref, amount: 0, currency: "NGN" } });
  }

  assertEquals(url.host, "supabase.test");
  assertEquals(req.headers.get("apikey"), "service-role-test");
  const table = url.pathname.replace("/rest/v1/", "");

  if (table === "store_settings") return respond(db.settings);
  if (table === "products") {
    const ids = (url.searchParams.get("id") ?? "").replace(/^in\.\(|\)$/g, "").split(",").map(s => s.replace(/"/g, ""));
    return respond(db.products.filter(p => ids.includes(p.id)));
  }
  if (table === "rpc/check_promo") return respond(db.promos[body.p_code] ?? null);
  if (table === "rpc/mark_order_paid" || table === "rpc/mark_order_failed") {
    db.rpcCalls.push({ fn: table, ...body });
    const order = db.orders.find(o => o.reference === body.p_reference)!;
    if (table === "rpc/mark_order_failed") { order.status = "failed"; return respond("failed"); }
    if (order.status !== "pending") return respond(order.status);
    order.status = body.p_amount === Math.round(Number(order.total) * 100) ? "paid" : "amount_mismatch";
    return respond(order.status);
  }
  if (table === "orders" && req.method === "POST") {
    const row = { id: crypto.randomUUID(), status: "pending", ...body };
    db.orders.push(row);
    return respond(wantsObject ? { id: row.id } : [{ id: row.id }], 201);
  }
  if (table === "orders" && req.method === "PATCH") {
    const id = url.searchParams.get("id")!.replace("eq.", "");
    Object.assign(db.orders.find(o => o.id === id)!, body);
    return respond(undefined, 204);
  }
  if (table === "orders" && req.method === "GET") {
    const ref = url.searchParams.get("reference")!.replace("eq.", "");
    const rows = db.orders.filter(o => o.reference === ref);
    return wantsObject ? (rows[0] ? respond(rows[0]) : respond({ message: "none" }, 406)) : respond(rows);
  }
  if (table === "order_items") {
    db.items.push(...body);
    return respond(undefined, 201);
  }
  throw new Error(`Unexpected request ${req.method} ${req.url}`);
};

const customer = { name: "Ada Obi", email: "Ada@Example.com", phone: "", address: "12 Marina Road", city: "Lagos", zip: "100001", country: "Nigeria" };
const post = (fn: (r: Request) => Promise<Response>, body: unknown) =>
  fn(new Request("http://localhost/", { method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json" } }));

Deno.test("create-order prices the cart on the server and starts a Paystack payment", async () => {
  db = freshDb();
  // The browser sends ids and quantities only; any price it sent would be ignored.
  const res = await post(createOrder, { items: [{ id: "p3", qty: 2, price: 1 }, { id: "p14", qty: 1 }], customer, promo: "welcome10" });
  const out = await res.json();
  assertEquals(res.status, 200, JSON.stringify(out));
  // 2×65,000 + 22,000 = 152,000; −10% = 136,800; free shipping; VAT 7.5% = 10,260
  assertEquals(out.total, 147060);
  assert(out.authorization_url.startsWith("https://checkout.paystack.com/AM-"));
  assert(/^AM-[A-Z0-9]{14}$/.test(out.reference));

  const [order] = db.orders;
  assertEquals([order.subtotal, order.discount, order.shipping, order.tax, order.total], [152000, 15200, 0, 10260, 147060]);
  assertEquals(order.email, "ada@example.com");
  assertEquals(order.promo_code, "WELCOME10");
  assertEquals(db.items.map(i => [i.product_id, i.quantity, i.unit_price]), [["p3", 2, 65000], ["p14", 1, 22000]]);

  const [init] = db.paystackInit;
  assertEquals(init.amount, 14706000); // kobo
  assertEquals(init.currency, "NGN");
  assertEquals(init.callback_url, "https://shop.test/shop/");
  assertEquals(init.reference, out.reference);
});

Deno.test("create-order adds shipping below the free-shipping threshold", async () => {
  db = freshDb();
  const out = await (await post(createOrder, { items: [{ id: "p14", qty: 1 }], customer })).json();
  assertEquals(out.total, 22000 + 3500 + 1650);
});

Deno.test("create-order refuses out-of-stock, inactive and unknown items", async () => {
  db = freshDb();
  for (const [items, msg] of [
    [[{ id: "p9", qty: 1 }], "Plant Pot is sold out."],
    [[{ id: "p14", qty: 3 }], "Only 2 of Hydro Steel Bottle left in stock."],
    [[{ id: "old", qty: 1 }], "no longer available"],
    [[{ id: "nope", qty: 1 }], "no longer available"],
  ] as const) {
    const res = await post(createOrder, { items, customer });
    assertEquals(res.status, 409);
    assert((await res.json()).error.includes(msg));
  }
  assertEquals(db.orders.length, 0);
  assertEquals(db.paystackInit.length, 0);
});

Deno.test("create-order validates input", async () => {
  db = freshDb();
  const cases: unknown[] = [
    null,
    { items: [], customer },
    { items: [{ id: "p3", qty: 0 }], customer },
    { items: [{ id: "p3", qty: 1.5 }], customer },
    { items: [{ id: "p3", qty: 1 }], customer: { ...customer, email: "nope" } },
    { items: [{ id: "p3", qty: 1 }], customer: { ...customer, address: "" } },
  ];
  for (const body of cases) assertEquals((await post(createOrder, body)).status, 400, JSON.stringify(body));
  const bad = await post(createOrder, { items: [{ id: "p3", qty: 1 }], customer, promo: "FAKE" });
  assertEquals(bad.status, 400);
  assertEquals(db.orders.length, 0);
});

Deno.test("verify-order marks the order paid only when Paystack confirms the full amount", async () => {
  db = freshDb();
  const { reference } = await (await post(createOrder, { items: [{ id: "p3", qty: 1 }], customer })).json();

  // Customer came back without paying.
  let r = await (await post(verifyOrder, { reference })).json();
  assertEquals(r.status, "failed");

  // New order, paid in full.
  const second = await (await post(createOrder, { items: [{ id: "p3", qty: 1 }], customer })).json();
  db.paystackTx[second.reference] = { status: "success", reference: second.reference, amount: 7337500, currency: "NGN" }; // 65,000 + 3,500 shipping + 4,875 VAT
  r = await (await post(verifyOrder, { reference: second.reference })).json();
  assertEquals(r, { reference: second.reference, status: "paid", email: "ada@example.com", total: 73375, currency: "NGN" });

  // Calling again doesn't ask Paystack or the database to pay it twice.
  const calls = db.rpcCalls.length;
  r = await (await post(verifyOrder, { reference: second.reference })).json();
  assertEquals(r.status, "paid");
  assertEquals(db.rpcCalls.length, calls);
});

Deno.test("verify-order flags an underpaid transaction", async () => {
  db = freshDb();
  const { reference } = await (await post(createOrder, { items: [{ id: "p3", qty: 1 }], customer })).json();
  db.paystackTx[reference] = { status: "success", reference, amount: 100, currency: "NGN" };
  const r = await (await post(verifyOrder, { reference })).json();
  assertEquals(r.status, "amount_mismatch");
});

Deno.test("verify-order rejects malformed and unknown references", async () => {
  db = freshDb();
  assertEquals((await post(verifyOrder, { reference: "../../etc" })).status, 400);
  assertEquals((await post(verifyOrder, { reference: "AM-DOESNOTEXIST" })).status, 404);
});
