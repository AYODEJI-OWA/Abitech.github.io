# AbiMart backend setup (Supabase + Paystack)

The shop runs in **demo mode** until you finish these steps: sample products
from `products.js` and no real payments. Once `config.js` points at your
Supabase project, products come from the database and checkout goes through
Paystack.

## How it fits together

```
Browser (GitHub Pages)          Supabase                          Paystack
──────────────────────          ────────                          ────────
shop/ ── reads products ──────▶ Postgres (products, settings)
      ── "Pay with Paystack" ─▶ create-order function ──────────▶ start transaction
      ◀──────────── redirect to Paystack checkout page ◀──────────┘
customer pays on Paystack ──────────────────────────────────────▶
      ◀──────────── redirect back with ?reference=… ◀─────────────┘
      ── verify-order ────────▶ asks Paystack, marks order paid ─▶ verify
                                paystack-webhook ◀─────────────── charge.success
```

- Prices are always recalculated on the server from the database. The browser
  sends only product ids and quantities.
- An order is marked **paid** only after Paystack confirms the charge, and the
  amount must match the order total exactly.
- Stock goes down when an order is paid, once, even though both the webhook
  and the browser report the payment.
- Your Paystack secret key and Supabase service role key only live in
  Supabase's function secrets. Nothing secret is in this repository.

## What you need

- A free [Supabase](https://supabase.com) account
- A [Paystack](https://paystack.com) account (test mode works straight away)
- [Node.js](https://nodejs.org) 18+ on your computer, to run the Supabase CLI with `npx`

## 1. Create the Supabase project

1. In Supabase, create a new project. Note the **project ref**, the part
   before `.supabase.co` in the project URL.
2. Open **SQL Editor**, paste the contents of
   `supabase/migrations/20261127000000_store.sql`, and run it.
3. Paste the contents of `supabase/seed.sql` and run it. This adds the 16
   starter products, store settings and promo codes.

## 2. Get your Paystack keys

In Paystack, go to **Settings > API Keys & Webhooks** and copy the **Test
Secret Key** (`sk_test_…`). Keep it private.

## 3. Deploy the functions

From the repository folder on your computer:

```bash
npx supabase login
npx supabase link --project-ref YOUR_PROJECT_REF

npx supabase secrets set \
  PAYSTACK_SECRET_KEY=sk_test_xxxxxxxxxxxx \
  SITE_URL=https://ayodeji-owa.github.io/Abitech.github.io/shop/

npx supabase functions deploy create-order
npx supabase functions deploy verify-order
npx supabase functions deploy paystack-webhook
```

`SITE_URL` is where Paystack sends customers after they pay. It must be the
shop's public address.

## 4. Point Paystack's webhook at Supabase

In Paystack, under **Settings > API Keys & Webhooks**, set the **Test Webhook
URL** to:

```
https://YOUR_PROJECT_REF.supabase.co/functions/v1/paystack-webhook
```

This records payments even when a customer closes the tab before returning
to the shop.

## 5. Connect the shop

In Supabase, go to **Project Settings > API** and copy the **Project URL** and
the **anon / publishable key**. Put them in `shop/config.js`:

```js
window.BACKEND = {
  supabaseUrl: "https://YOUR_PROJECT_REF.supabase.co",
  supabaseAnonKey: "sb_publishable_…"
};
```

The anon key is meant to be public. Row level security means it can only read
products and settings, check a promo code, and add a newsletter email. Never
put the **service role** key or the Paystack secret key in this file.

Commit and push. The footer changes from "Demo mode" to "Payments are
processed securely by Paystack".

## 6. Test a payment

Place an order and use one of Paystack's
[test cards](https://paystack.com/docs/payments/test-payments/), for example
`4084 0840 8408 4081`, CVV `408`, any future expiry date. Then check:

- You land back on the shop with "Thank you for your order!"
- **Table Editor > orders** shows the order with status `paid`
- That product's stock went down

## Running the store day to day

Use Supabase's **Table Editor**:

| Task | Where |
|---|---|
| Add, edit, hide products | `products`. Set `active` to false to hide one. `art` picks the picture: headphones, watch, speaker, shoe, bag, shirt, lamp, mug, plant, bottle, perfume, mat, dumbbell, flask, camera, glasses |
| See orders to ship | `orders`, filtered to `status = paid`; items are in `order_items` |
| Change shipping, VAT, free-shipping threshold | `store_settings` |
| Add or end promo codes | `promo_codes`. `rate` 0.15 = 15% off |
| Newsletter list | `newsletter_subscribers` |

Order statuses:

- `pending`: the customer went to Paystack but hasn't paid, or abandoned the payment. Safe to ignore.
- `paid`: Paystack confirmed the full amount. Ship it.
- `failed`: the payment was declined or abandoned.
- `amount_mismatch`: Paystack charged a different amount from the order total. Check it in Paystack before shipping.

## Going live

1. Activate your business on Paystack.
2. Re-run `npx supabase secrets set PAYSTACK_SECRET_KEY=sk_live_…`.
3. Set the **Live Webhook URL** in Paystack to the same function URL.

## Known limits

- Stock isn't held while a customer is on the Paystack page. If two people
  buy the last item at the same moment, both payments succeed and stock stops
  at 0. Refund one of them from the Paystack dashboard.
- No confirmation emails yet. Paystack sends its own payment receipt.
- There's no admin page in the shop. Supabase's Table Editor is the admin.

## Developer notes

- `npx supabase db push` applies the migration instead of the SQL Editor.
- After changing `shop/products.js`, run `node scripts/make-seed.js` to
  regenerate `supabase/seed.sql`.
- Backend tests (needs [Deno](https://deno.com)):
  `cd supabase/functions && deno test --allow-env tests/`
