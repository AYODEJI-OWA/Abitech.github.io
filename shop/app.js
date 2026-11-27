(function () {
  "use strict";

  // ---------- Mode ----------
  // With Supabase configured in config.js the shop loads products from the
  // database and takes real payments through Paystack. Without it, it runs on
  // the sample data in products.js and checkout is simulated.
  const BACKEND = window.BACKEND || {};
  const API = BACKEND.supabaseUrl && BACKEND.supabaseAnonKey
    ? { url: BACKEND.supabaseUrl.replace(/\/+$/, ""), key: BACKEND.supabaseAnonKey }
    : null;

  let CFG = { ...window.STORE_CONFIG };
  let PRODUCTS = [];
  let byId = {};

  const $ = (sel, root = document) => root.querySelector(sel);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  let money;
  const fmt = n => money.format(n);
  function setCurrency() {
    // Whole amounts show without decimals (₦185,000); fractions show kobo.
    const whole = new Intl.NumberFormat(CFG.locale, { style: "currency", currency: CFG.currency, maximumFractionDigits: 0 });
    const exact = new Intl.NumberFormat(CFG.locale, { style: "currency", currency: CFG.currency, minimumFractionDigits: 2 });
    money = { format: n => (Number.isInteger(Math.round(n * 100) / 100) ? whole : exact).format(n) };
  }
  setCurrency();

  // ---------- Storage (safe in private mode) ----------
  const store = {
    get(key, fallback) {
      try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch { return fallback; }
    },
    set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* ignore */ } }
  };

  const state = {
    category: "All",
    query: "",
    sort: "featured",
    cart: store.get("abimart.cart", {}),        // { productId: qty }
    wishlist: new Set(store.get("abimart.wish", [])),
    promo: null,                                 // { code, rate }
    wishOnly: false,
    loaded: false
  };

  // ---------- Backend calls ----------
  function apiHeaders(extra = {}) {
    return { apikey: API.key, Authorization: `Bearer ${API.key}`, ...extra };
  }
  async function rest(path, init = {}) {
    const res = await fetch(`${API.url}/rest/v1/${path}`, { ...init, headers: apiHeaders(init.headers) });
    if (!res.ok) throw Object.assign(new Error(`Request failed (${res.status})`), { status: res.status });
    return res.status === 204 || res.status === 201 ? null : res.json();
  }
  async function callFunction(name, body) {
    const res = await fetch(`${API.url}/functions/v1/${name}`, {
      method: "POST",
      headers: apiHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify(body)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(data.error || "Something went wrong. Please try again."), { status: res.status });
    return data;
  }

  async function loadCatalog() {
    if (!API) {
      PRODUCTS = window.PRODUCTS;
      return;
    }
    const [products, settings] = await Promise.all([
      rest("products?select=id,name,category,description,price,old_price,rating,reviews,stock,art,hue&order=sort_order.asc,name.asc"),
      rest("store_settings?select=currency,free_shipping_over,shipping_fee,tax_rate")
    ]);
    PRODUCTS = products.map(p => ({
      id: p.id, name: p.name, category: p.category, description: p.description,
      price: Number(p.price), oldPrice: p.old_price === null ? null : Number(p.old_price),
      rating: Number(p.rating), reviews: p.reviews, stock: p.stock, art: p.art, hue: p.hue
    }));
    const s = settings[0];
    if (s) {
      CFG = {
        ...CFG,
        currency: s.currency,
        freeShippingOver: Number(s.free_shipping_over),
        shippingFee: Number(s.shipping_fee),
        taxRate: Number(s.tax_rate)
      };
      setCurrency();
    }
  }

  function indexProducts() {
    byId = Object.fromEntries(PRODUCTS.map(p => [p.id, p]));
    // Drop cart entries for products that no longer exist or are out of stock.
    for (const id of Object.keys(state.cart)) {
      const p = byId[id];
      if (!p || p.stock === 0) delete state.cart[id];
      else state.cart[id] = Math.min(state.cart[id], p.stock);
    }
    saveCart();
  }

  // ---------- Product illustrations (inline SVG, no external images) ----------
  const W = 'fill="#fff" fill-opacity=".92"';
  const S = 'fill="none" stroke="#fff" stroke-opacity=".92" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"';
  const ART = {
    headphones: `<path d="M50 120v-20a50 50 0 0 1 100 0v20" ${S}/><rect x="38" y="112" width="26" height="44" rx="10" ${W}/><rect x="136" y="112" width="26" height="44" rx="10" ${W}/>`,
    watch: `<rect x="80" y="40" width="40" height="30" rx="6" ${W}/><rect x="80" y="130" width="40" height="30" rx="6" ${W}/><circle cx="100" cy="100" r="38" ${W}/><path d="M100 80v22l14 10" stroke="currentColor" stroke-width="6" stroke-linecap="round" fill="none"/>`,
    speaker: `<rect x="62" y="44" width="76" height="112" rx="18" ${W}/><circle cx="100" cy="118" r="22" fill="currentColor" opacity=".5"/><circle cx="100" cy="72" r="9" fill="currentColor" opacity=".5"/>`,
    shoe: `<path d="M34 128c0-14 6-40 18-40 14 0 18 16 38 18s42 6 62 16c10 5 14 12 14 20H34z" ${W}/><path d="M34 142h132" ${S}/>`,
    bag: `<path d="M76 70v-8a24 24 0 0 1 48 0v8" ${S}/><rect x="52" y="68" width="96" height="92" rx="16" ${W}/><rect x="74" y="104" width="52" height="30" rx="6" fill="currentColor" opacity=".35"/>`,
    shirt: `<path d="M78 46l-36 20 14 30 14-6v66h60V90l14 6 14-30-36-20c-4 10-12 16-22 16s-18-6-22-16z" ${W}/>`,
    lamp: `<path d="M70 158h60" ${S}/><path d="M100 158V110l-22-30" ${S}/><path d="M58 66l40-20 18 36-40 20z" ${W}/>`,
    mug: `<rect x="56" y="68" width="72" height="84" rx="12" ${W}/><path d="M128 88h10a16 16 0 0 1 0 32h-10" ${S}/><path d="M78 40c-6 8 6 12 0 20M100 40c-6 8 6 12 0 20" ${S} stroke-width="5"/>`,
    plant: `<path d="M68 120h64l-8 40H76z" ${W}/><path d="M100 120V78" ${S}/><path d="M100 92c-24 0-34-18-34-34 20 0 34 12 34 34zM100 84c0-24 14-38 34-38 0 22-12 38-34 38z" ${W}/>`,
    bottle: `<rect x="88" y="34" width="24" height="22" rx="4" ${W}/><rect x="70" y="56" width="60" height="104" rx="14" ${W}/><rect x="80" y="90" width="40" height="36" rx="4" fill="currentColor" opacity=".35"/>`,
    perfume: `<rect x="90" y="40" width="20" height="22" rx="3" ${W}/><rect x="62" y="66" width="76" height="92" rx="22" ${W}/><circle cx="100" cy="112" r="18" fill="currentColor" opacity=".35"/>`,
    mat: `<rect x="40" y="86" width="96" height="52" rx="6" ${W}/><circle cx="140" cy="112" r="26" ${W}/><circle cx="140" cy="112" r="10" fill="currentColor" opacity=".35"/>`,
    dumbbell: `<path d="M62 100h76" ${S} stroke-width="12"/><rect x="36" y="72" width="26" height="56" rx="6" ${W}/><rect x="138" y="72" width="26" height="56" rx="6" ${W}/><rect x="24" y="84" width="14" height="32" rx="4" ${W}/><rect x="162" y="84" width="14" height="32" rx="4" ${W}/>`,
    flask: `<rect x="84" y="32" width="32" height="18" rx="5" ${W}/><path d="M80 56h40v8c10 6 14 14 14 24v60a12 12 0 0 1-12 12H78a12 12 0 0 1-12-12V88c0-10 4-18 14-24z" ${W}/>`,
    camera: `<path d="M48 70h28l10-14h28l10 14h28a8 8 0 0 1 8 8v66a8 8 0 0 1-8 8H48a8 8 0 0 1-8-8V78a8 8 0 0 1 8-8z" ${W}/><circle cx="100" cy="110" r="26" fill="currentColor" opacity=".45"/><circle cx="100" cy="110" r="14" ${W}/>`,
    glasses: `<circle cx="66" cy="108" r="26" ${W}/><circle cx="134" cy="108" r="26" ${W}/><path d="M92 104q8-8 16 0M40 100l-10-16M160 100l10-16" ${S}/>`
  };
  function art(p) {
    const g = `g${esc(p.id)}`;
    const hue = Number(p.hue) || 0;
    return `<svg viewBox="0 0 200 200" role="img" aria-label="${esc(p.name)}" style="color:hsl(${hue} 60% 30%)">
      <defs><linearGradient id="${g}" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="hsl(${hue} 75% 66%)"/><stop offset="1" stop-color="hsl(${(hue + 35) % 360} 70% 48%)"/>
      </linearGradient></defs>
      <rect width="200" height="200" fill="url(#${g})"/>
      <circle cx="160" cy="36" r="60" fill="#fff" opacity=".08"/>
      ${ART[p.art] || ART.bag}
    </svg>`;
  }
  const stars = r => {
    const full = Math.round(r);
    return `<span class="stars" aria-hidden="true">${"★".repeat(full)}${"☆".repeat(5 - full)}</span>`;
  };
  const heart = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z"/></svg>';

  // ---------- Catalog ----------
  let categories = ["All"];

  function renderCategories() {
    $("#categories").innerHTML = categories.map(c =>
      `<button class="chip" role="tab" data-cat="${esc(c)}" aria-selected="${c === state.category && !state.wishOnly}">${esc(c)}</button>`
    ).join("");
    $("#footer-cats").innerHTML = categories.slice(1).map(c => `<li><button data-cat="${esc(c)}">${esc(c)}</button></li>`).join("");
  }

  function filtered() {
    const q = state.query.trim().toLowerCase();
    let list = PRODUCTS.filter(p => {
      if (state.wishOnly && !state.wishlist.has(p.id)) return false;
      if (state.category === "On sale" && !p.oldPrice) return false;
      if (!["All", "On sale"].includes(state.category) && p.category !== state.category) return false;
      if (q && !(`${p.name} ${p.category} ${p.description}`.toLowerCase().includes(q))) return false;
      return true;
    });
    const sorters = {
      "price-asc": (a, b) => a.price - b.price,
      "price-desc": (a, b) => b.price - a.price,
      rating: (a, b) => b.rating - a.rating,
      name: (a, b) => a.name.localeCompare(b.name)
    };
    if (sorters[state.sort]) list = [...list].sort(sorters[state.sort]);
    return list;
  }

  function renderGrid() {
    if (!state.loaded) return;
    const list = filtered();
    $("#grid").innerHTML = list.map(p => {
      const off = p.oldPrice ? Math.round((1 - p.price / p.oldPrice) * 100) : 0;
      const out = p.stock === 0;
      const wished = state.wishlist.has(p.id);
      return `<article class="card">
        <div class="card-media">
          <button class="media-btn" data-open="${esc(p.id)}" aria-label="View ${esc(p.name)}">${art(p)}</button>
          ${out ? '<span class="tag out">Sold out</span>' : off ? `<span class="tag">-${off}%</span>` : ""}
          <button class="wish ${wished ? "on" : ""}" data-wish="${esc(p.id)}" aria-pressed="${wished}" aria-label="${wished ? "Remove from" : "Add to"} wishlist">${heart}</button>
        </div>
        <div class="card-body">
          <span class="card-cat">${esc(p.category)}</span>
          <button class="card-title" data-open="${esc(p.id)}">${esc(p.name)}</button>
          <div class="rating">${stars(p.rating)} <span>${p.rating} (${p.reviews})</span></div>
          <div class="price-line"><span class="price">${fmt(p.price)}</span>${p.oldPrice ? `<span class="old">${fmt(p.oldPrice)}</span>` : ""}</div>
          <div class="card-foot">
            <button class="btn ${out ? "btn-ghost" : "btn-primary"}" data-add="${esc(p.id)}" ${out ? "disabled" : ""}>${out ? "Out of stock" : "Add to cart"}</button>
          </div>
        </div>
      </article>`;
    }).join("");
    const label = state.wishOnly ? "in your wishlist" : state.category === "All" ? "" : `in ${state.category}`;
    $("#result-count").textContent = `${list.length} product${list.length === 1 ? "" : "s"} ${label}`.trim();
    $("#empty").hidden = list.length > 0;
    $("#empty-msg").textContent = state.wishOnly ? "Your wishlist is empty. Tap the heart on any product to save it." : "No products match your search.";
  }

  function setCategory(cat) {
    state.category = cat;
    state.wishOnly = false;
    renderCategories();
    renderGrid();
    $("#catalog").scrollIntoView({ behavior: "smooth" });
  }

  // ---------- Cart ----------
  // Totals use the same formula as the server (supabase/functions/_shared/pricing.ts),
  // in kobo, so the preview matches what Paystack charges.
  const toMinor = n => Math.round(Number(n) * 100);
  const cartQty = () => Object.values(state.cart).reduce((a, b) => a + b, 0);
  const subtotal = () => Object.entries(state.cart).reduce((sum, [id, q]) => sum + byId[id].price * q, 0);
  function totals() {
    const sub = Object.entries(state.cart).reduce((sum, [id, q]) => sum + toMinor(byId[id].price) * q, 0);
    const discount = Math.round(sub * (state.promo ? state.promo.rate : 0));
    const afterDiscount = sub - discount;
    const shipping = sub === 0 || afterDiscount >= toMinor(CFG.freeShippingOver) ? 0 : toMinor(CFG.shippingFee);
    const tax = Math.round(afterDiscount * CFG.taxRate);
    const m = n => n / 100;
    return { sub: m(sub), discount: m(discount), shipping: m(shipping), tax: m(tax), total: m(afterDiscount + shipping + tax) };
  }

  function saveCart() { store.set("abimart.cart", state.cart); }

  function addToCart(id, qty = 1) {
    const p = byId[id];
    if (!p || p.stock === 0) return;
    const current = state.cart[id] || 0;
    const next = Math.min(current + qty, p.stock);
    if (next === current) { toast(`Only ${p.stock} of ${p.name} in stock`); return; }
    state.cart[id] = next;
    saveCart();
    renderCart();
    bump("#cart-count");
    toast(`Added ${p.name} to cart`);
  }

  function setQty(id, qty) {
    const p = byId[id];
    if (qty <= 0) delete state.cart[id];
    else state.cart[id] = Math.min(qty, p.stock);
    saveCart();
    renderCart();
  }

  function renderCart() {
    const count = cartQty();
    const badge = $("#cart-count");
    badge.textContent = count;
    badge.hidden = count === 0;
    $("#cart-btn").setAttribute("aria-label", `Open cart, ${count} item${count === 1 ? "" : "s"}`);

    const entries = Object.entries(state.cart).filter(([id]) => byId[id]);
    $("#cart-items").innerHTML = entries.length === 0
      ? `<div class="cart-empty"><p>Your cart is empty.</p><button class="btn btn-ghost" data-close>Start shopping</button></div>`
      : entries.map(([id, q]) => {
          const p = byId[id];
          return `<div class="line">
            <div class="line-art">${art(p)}</div>
            <div>
              <p class="line-name">${esc(p.name)}</p>
              <span class="line-price">${fmt(p.price)} each</span>
            </div>
            <div class="line-right">
              <strong>${fmt(p.price * q)}</strong>
              <div class="qty">
                <button data-dec="${esc(id)}" aria-label="Decrease ${esc(p.name)}">−</button>
                <span aria-label="Quantity">${q}</span>
                <button data-inc="${esc(id)}" aria-label="Increase ${esc(p.name)}" ${q >= p.stock ? "disabled" : ""}>+</button>
              </div>
              <button class="remove" data-remove="${esc(id)}">Remove</button>
            </div>
          </div>`;
        }).join("");

    const sub = state.loaded ? subtotal() : 0;
    $("#cart-footer").hidden = entries.length === 0;
    $("#cart-subtotal").textContent = fmt(sub);
    const left = CFG.freeShippingOver - sub;
    $("#ship-bar").style.width = `${Math.min(100, (sub / CFG.freeShippingOver) * 100)}%`;
    $("#ship-msg").textContent = left > 0
      ? `Add ${fmt(left)} more for free shipping`
      : "You've unlocked free shipping!";
  }

  // ---------- Wishlist ----------
  function toggleWish(id) {
    if (state.wishlist.has(id)) state.wishlist.delete(id); else state.wishlist.add(id);
    store.set("abimart.wish", [...state.wishlist]);
    renderWishBadge();
    renderGrid();
  }
  function renderWishBadge() {
    const b = $("#wish-count");
    b.textContent = state.wishlist.size;
    b.hidden = state.wishlist.size === 0;
  }

  // ---------- Overlays ----------
  let openLayer = null;
  let lastFocus = null;
  function openPanel(el) {
    closePanel();
    lastFocus = document.activeElement;
    openLayer = el;
    $("#overlay").hidden = false;
    document.body.classList.add("locked");
    if (el.classList.contains("drawer")) {
      el.classList.add("open");
      el.setAttribute("aria-hidden", "false");
    } else {
      el.hidden = false;
    }
    const focusable = el.querySelector("button:not([hidden]), input, select");
    if (focusable) setTimeout(() => focusable.focus(), 50);
  }
  function closePanel() {
    if (!openLayer) return;
    if (openLayer.classList.contains("drawer")) {
      openLayer.classList.remove("open");
      openLayer.setAttribute("aria-hidden", "true");
    } else {
      openLayer.hidden = true;
    }
    openLayer = null;
    $("#overlay").hidden = true;
    document.body.classList.remove("locked");
    if (lastFocus && document.contains(lastFocus)) lastFocus.focus();
  }

  // ---------- Product modal ----------
  let modalProduct = null;
  function openProduct(id) {
    const p = byId[id];
    if (!p) return;
    modalProduct = p;
    $("#pm-art").innerHTML = art(p);
    $("#pm-cat").textContent = p.category;
    $("#pm-title").textContent = p.name;
    $("#pm-rating").innerHTML = `${stars(p.rating)} <span>${p.rating} · ${p.reviews} reviews</span>`;
    $("#pm-price").innerHTML = `<span class="price">${fmt(p.price)}</span>${p.oldPrice ? `<span class="old">${fmt(p.oldPrice)}</span>` : ""}`;
    $("#pm-desc").textContent = p.description;
    const stock = $("#pm-stock");
    stock.className = "stock " + (p.stock === 0 ? "none" : p.stock < 10 ? "low" : "ok");
    stock.textContent = p.stock === 0 ? "Out of stock" : p.stock < 10 ? `Only ${p.stock} left` : "In stock";
    const qty = $("#pm-qty");
    qty.value = 1;
    qty.max = p.stock || 1;
    qty.disabled = p.stock === 0;
    const add = $("#pm-add");
    add.disabled = p.stock === 0;
    add.textContent = p.stock === 0 ? "Out of stock" : "Add to cart";
    openPanel($("#product-modal"));
  }

  // ---------- Checkout ----------
  function renderSummary() {
    $("#summary-items").innerHTML = Object.entries(state.cart).map(([id, q]) =>
      `<div class="sum-line"><span>${esc(byId[id].name)} × ${q}</span><span>${fmt(byId[id].price * q)}</span></div>`
    ).join("");
    const t = totals();
    $("#sum-subtotal").textContent = fmt(t.sub);
    $("#sum-discount-row").hidden = !t.discount;
    $("#sum-discount").textContent = `−${fmt(t.discount)}`;
    $("#sum-shipping").textContent = t.shipping ? fmt(t.shipping) : "Free";
    $("#sum-tax-label").textContent = `VAT (${+(CFG.taxRate * 100).toFixed(2)}%)`;
    $("#sum-tax").textContent = fmt(t.tax);
    $("#sum-total").textContent = fmt(t.total);
  }

  function openCheckout() {
    if (cartQty() === 0) return;
    $("#checkout-form").hidden = false;
    $("#confirmation").hidden = true;
    setPlacing(false);
    renderSummary();
    openPanel($("#checkout-modal"));
  }

  async function applyPromo() {
    const code = $("#promo").value.trim().toUpperCase();
    const msg = $("#promo-msg");
    const btn = $("#promo-apply");
    if (!code) { state.promo = null; msg.textContent = ""; renderSummary(); return; }
    let rate = null;
    btn.disabled = true;
    try {
      if (API) {
        const r = await rest("rpc/check_promo", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ p_code: code })
        });
        rate = r === null ? null : Number(r);
      } else {
        rate = CFG.promoCodes[code] ?? null;
      }
    } catch {
      msg.textContent = "Couldn't check that code. Please try again.";
      msg.className = "promo-msg err";
      return;
    } finally {
      btn.disabled = false;
    }
    if (rate) {
      state.promo = { code, rate };
      msg.textContent = `${code} applied: ${Math.round(rate * 100)}% off`;
      msg.className = "promo-msg ok";
    } else {
      state.promo = null;
      msg.textContent = "That code isn't valid.";
      msg.className = "promo-msg err";
    }
    renderSummary();
  }

  const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  function validateCheckout(form) {
    const f = form.elements;
    const checks = [
      [f.name, v => v.trim().length >= 2],
      [f.email, v => EMAIL.test(v.trim())],
      [f.address, v => v.trim().length >= 4],
      [f.city, v => v.trim().length >= 2],
      [f.zip, v => v.trim().length >= 3],
      [f.country, v => v.trim().length >= 2]
    ];
    let firstBad = null;
    for (const [input, ok] of checks) {
      const good = ok(input.value);
      input.classList.toggle("invalid", !good);
      input.setAttribute("aria-invalid", String(!good));
      if (!good && !firstBad) firstBad = input;
    }
    if (firstBad) { firstBad.focus(); toast("Please check the highlighted fields"); }
    return !firstBad;
  }

  function setPlacing(on) {
    const btn = $("#place-order");
    btn.disabled = on;
    btn.textContent = on ? "Taking you to Paystack…" : API ? "Pay with Paystack" : "Place demo order";
  }

  function showResult(kind, title, html) {
    const icon = $("#conf-icon");
    icon.className = `check ${kind}`;
    icon.textContent = kind === "ok" ? "✓" : kind === "wait" ? "…" : "!";
    $("#conf-title").textContent = title;
    $("#conf-msg").innerHTML = html;
    $("#checkout-form").hidden = true;
    $("#confirmation").hidden = false;
    if (openLayer !== $("#checkout-modal")) openPanel($("#checkout-modal"));
    setTimeout(() => $("#confirmation button").focus(), 60);
  }

  function clearCart() {
    state.cart = {};
    state.promo = null;
    $("#promo").value = "";
    $("#promo-msg").textContent = "";
    saveCart();
    renderCart();
  }

  async function placeOrder(form) {
    const f = form.elements;
    const customer = {
      name: f.name.value.trim(), email: f.email.value.trim(), phone: f.phone.value.trim(),
      address: f.address.value.trim(), city: f.city.value.trim(), zip: f.zip.value.trim(), country: f.country.value.trim()
    };

    if (!API) {
      // Demo mode: nothing is charged; the order is kept in this browser only.
      const id = "AM-" + Date.now().toString(36).toUpperCase().slice(-6);
      const orders = store.get("abimart.orders", []);
      orders.push({ id, date: new Date().toISOString(), items: { ...state.cart }, total: totals().total });
      store.set("abimart.orders", orders);
      clearCart();
      form.reset();
      showResult("ok", "Thank you for your order!",
        `Demo order <strong>${esc(id)}</strong> is confirmed. No payment was taken because the shop is in demo mode.`);
      return;
    }

    setPlacing(true);
    try {
      const res = await callFunction("create-order", {
        items: Object.entries(state.cart).map(([id, qty]) => ({ id, qty })),
        customer,
        promo: state.promo ? state.promo.code : ""
      });
      store.set("abimart.pending", { reference: res.reference, at: Date.now() });
      window.location.assign(res.authorization_url);
    } catch (e) {
      setPlacing(false);
      toast(e.message);
      if (e.status === 409) refreshCatalog(); // stock changed; show the latest numbers
    }
  }

  // Paystack sends the customer back to this page with ?reference=...
  async function handlePaymentReturn() {
    const params = new URLSearchParams(location.search);
    const reference = params.get("reference") || params.get("trxref");
    if (!reference || !API) return;
    params.delete("reference");
    params.delete("trxref");
    const clean = location.pathname + (params.toString() ? `?${params}` : "") + location.hash;
    history.replaceState(null, "", clean);

    showResult("wait", "Checking your payment…", "This only takes a moment.");
    try {
      const r = await callFunction("verify-order", { reference });
      const ref = `<strong>${esc(r.reference)}</strong>`;
      if (r.status === "paid") {
        clearCart();
        store.set("abimart.pending", null);
        showResult("ok", "Thank you for your order!",
          `Order ${ref} is paid and confirmed. We'll email <strong>${esc(r.email)}</strong> when it ships.`);
        refreshCatalog();
      } else if (r.status === "pending") {
        showResult("wait", "Payment not finished yet",
          `We haven't received payment for order ${ref}. If you completed it, refresh this page in a minute. Your cart is still saved.`);
      } else {
        showResult("fail", "Payment didn't go through",
          `Order ${ref} wasn't charged. Your cart is still saved, so you can try again.`);
      }
    } catch (e) {
      showResult("wait", "We couldn't confirm your payment yet",
        `${esc(e.message)} Your reference is <strong>${esc(reference)}</strong>.`);
    }
  }

  async function refreshCatalog() {
    try {
      await loadCatalog();
      indexProducts();
      renderGrid();
      renderCart();
    } catch { /* keep what we have */ }
  }

  // ---------- Toast ----------
  let toastTimer;
  function toast(text) {
    const t = $("#toast");
    t.textContent = text;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("show"), 3000);
  }
  function bump(sel) {
    const el = $(sel);
    el.classList.remove("bump");
    void el.offsetWidth;
    el.classList.add("bump");
  }

  // ---------- Events ----------
  document.addEventListener("click", e => {
    const t = e.target.closest("button, [data-close]");
    if (!t) return;
    const d = t.dataset;
    if (d.open) openProduct(d.open);
    else if (d.add) addToCart(d.add);
    else if (d.wish) toggleWish(d.wish);
    else if (d.inc) setQty(d.inc, state.cart[d.inc] + 1);
    else if (d.dec) setQty(d.dec, state.cart[d.dec] - 1);
    else if (d.remove) setQty(d.remove, 0);
    else if (d.cat) setCategory(d.cat);
    else if (d.jump === "sale") setCategory("On sale");
    else if (d.qty) {
      const q = $("#pm-qty");
      q.value = Math.max(1, Math.min(+q.max, (+q.value || 1) + +d.qty));
    }
    else if ("close" in d) closePanel();
  });

  $("#overlay").addEventListener("click", closePanel);
  document.addEventListener("keydown", e => { if (e.key === "Escape") closePanel(); });
  $("#cart-btn").addEventListener("click", () => openPanel($("#cart")));
  $("#checkout-btn").addEventListener("click", openCheckout);
  $("#wishlist-btn").addEventListener("click", () => {
    state.wishOnly = !state.wishOnly;
    state.category = "All";
    renderCategories();
    renderGrid();
    $("#catalog").scrollIntoView({ behavior: "smooth" });
  });
  $("#pm-add").addEventListener("click", () => {
    if (!modalProduct) return;
    addToCart(modalProduct.id, Math.max(1, +$("#pm-qty").value || 1));
    closePanel();
  });

  let searchTimer;
  $("#search").addEventListener("input", e => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => { state.query = e.target.value; renderGrid(); }, 120);
  });
  $("#search").addEventListener("keydown", e => {
    if (e.key === "Enter") $("#catalog").scrollIntoView({ behavior: "smooth" });
  });
  $("#sort").addEventListener("change", e => { state.sort = e.target.value; renderGrid(); });
  $("#clear-filters").addEventListener("click", () => {
    state.query = ""; state.category = "All"; state.wishOnly = false;
    $("#search").value = "";
    renderCategories(); renderGrid();
  });

  $("#promo-apply").addEventListener("click", applyPromo);
  $("#promo").addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); applyPromo(); } });

  const form = $("#checkout-form");
  form.addEventListener("input", e => {
    if (e.target.classList.contains("invalid")) { e.target.classList.remove("invalid"); e.target.removeAttribute("aria-invalid"); }
  });
  form.addEventListener("submit", e => {
    e.preventDefault();
    if (cartQty() === 0 || $("#place-order").disabled) return;
    if (validateCheckout(form)) placeOrder(form);
  });

  $("#newsletter-form").addEventListener("submit", async e => {
    e.preventDefault();
    const input = $("#nl-email");
    const email = input.value.trim().toLowerCase();
    if (!EMAIL.test(email)) { toast("Please enter a valid email"); input.focus(); return; }
    if (API) {
      try {
        await rest("newsletter_subscribers", {
          method: "POST",
          headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
          body: JSON.stringify({ email })
        });
      } catch (err) {
        if (err.status !== 409) { toast("Couldn't subscribe right now. Please try again."); return; }
        // 409 = already subscribed; treat as success.
      }
    }
    input.value = "";
    toast("Thanks! Your code is WELCOME10");
  });

  // Paystack restores the page from the back/forward cache if the customer
  // presses Back; re-enable the pay button.
  window.addEventListener("pageshow", e => { if (e.persisted) setPlacing(false); });

  // ---------- Init ----------
  async function init() {
    $("#year").textContent = new Date().getFullYear();
    $("#mode-note").textContent = API
      ? "Payments are processed securely by Paystack."
      : "Demo mode: no real payments are processed.";
    if (!API) $("#pay-note").textContent = "Demo mode: placing an order won't charge you. Connect Supabase and Paystack in config.js to take real payments.";
    renderWishBadge();
    renderCart();
    setPlacing(false);

    try {
      await loadCatalog();
    } catch (e) {
      $("#result-count").textContent = "";
      $("#empty").hidden = false;
      $("#empty-msg").textContent = "We couldn't load products right now. Please refresh the page.";
      $("#clear-filters").hidden = true;
      console.error(e);
      return;
    }
    state.loaded = true;
    indexProducts();
    categories = ["All", ...new Set(PRODUCTS.map(p => p.category)), "On sale"];
    document.querySelectorAll(".js-free-ship").forEach(el => { el.textContent = fmt(CFG.freeShippingOver); });
    renderCategories();
    renderGrid();
    renderCart();
    handlePaymentReturn();
  }
  init();
})();
