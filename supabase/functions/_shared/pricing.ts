// Order pricing, worked out in minor units (kobo) so there are no
// floating-point rounding errors. The shop's app.js uses the same formula
// for its preview; this server-side copy is the one customers are charged.

export interface Settings {
  free_shipping_over: number; // major units, e.g. 100000 naira
  shipping_fee: number;
  tax_rate: number;           // 0.075 = 7.5%
}

export interface PricedLine {
  unitMinor: number;
  quantity: number;
}

export interface Totals {
  subtotal: number;  // all in minor units
  discount: number;
  shipping: number;
  tax: number;
  total: number;
}

export const toMinor = (major: number | string) => Math.round(Number(major) * 100);
export const toMajor = (minor: number) => minor / 100;

export function priceOrder(lines: PricedLine[], settings: Settings, promoRate = 0): Totals {
  const subtotal = lines.reduce((sum, l) => sum + l.unitMinor * l.quantity, 0);
  const discount = Math.round(subtotal * promoRate);
  const afterDiscount = subtotal - discount;
  const shipping = subtotal === 0 || afterDiscount >= toMinor(settings.free_shipping_over)
    ? 0
    : toMinor(settings.shipping_fee);
  const tax = Math.round(afterDiscount * Number(settings.tax_rate));
  return { subtotal, discount, shipping, tax, total: afterDiscount + shipping + tax };
}
