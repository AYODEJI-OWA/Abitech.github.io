import { assertEquals } from "jsr:@std/assert@1.0.13";
import { priceOrder, toMinor } from "../_shared/pricing.ts";

const settings = { free_shipping_over: 100000, shipping_fee: 3500, tax_rate: 0.075 };

Deno.test("small order pays shipping and VAT", () => {
  const t = priceOrder([{ unitMinor: toMinor(22000), quantity: 2 }], settings);
  assertEquals(t, { subtotal: 4400000, discount: 0, shipping: 350000, tax: 330000, total: 5080000 });
});

Deno.test("free shipping once the discounted subtotal reaches the threshold", () => {
  const t = priceOrder([{ unitMinor: toMinor(100000), quantity: 1 }], settings);
  assertEquals(t.shipping, 0);
  // A 10% code takes it under the threshold, so shipping applies again.
  const d = priceOrder([{ unitMinor: toMinor(100000), quantity: 1 }], settings, 0.1);
  assertEquals(d.discount, 1000000);
  assertEquals(d.shipping, 350000);
  assertEquals(d.total, 9000000 + 350000 + 675000);
});

Deno.test("decimal prices round to whole kobo", () => {
  const t = priceOrder([{ unitMinor: toMinor("33.33"), quantity: 3 }], settings, 0.2);
  assertEquals(t.subtotal, 9999);
  assertEquals(t.discount, 2000);
  assertEquals(t.tax, 600);
  assertEquals(Number.isInteger(t.total), true);
});

Deno.test("empty cart costs nothing", () => {
  assertEquals(priceOrder([], settings).total, 0);
});
