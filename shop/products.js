// Product catalogue for demo mode.
// `art` picks the illustration drawn for the product (see ART in app.js).
// Demo data, used when the Supabase backend is not configured (see config.js).
// With the backend on, products and settings come from the database instead.
window.STORE_CONFIG = {
  name: "AbiMart",
  currency: "NGN",
  locale: "en-NG",
  freeShippingOver: 100000,
  shippingFee: 3500,
  taxRate: 0.075,
  promoCodes: { WELCOME10: 0.10, ABI20: 0.20 }
};

window.PRODUCTS = [
  { id: "p1",  name: "Aurora Wireless Headphones", category: "Electronics", price: 185000, oldPrice: 229000, rating: 4.7, reviews: 312, stock: 14, art: "headphones", hue: 258,
    description: "Over-ear headphones with active noise cancelling, 40-hour battery life and a soft memory-foam fit for long listening sessions." },
  { id: "p2",  name: "Pulse Smartwatch", category: "Electronics", price: 265000, rating: 4.5, reviews: 198, stock: 9, art: "watch", hue: 200,
    description: "Track heart rate, sleep and workouts. Water resistant to 50m, with a bright always-on display and 7-day battery." },
  { id: "p3",  name: "Echo Mini Speaker", category: "Electronics", price: 65000, rating: 4.3, reviews: 521, stock: 40, art: "speaker", hue: 12,
    description: "Pocket-sized Bluetooth speaker with surprisingly deep bass, IP67 waterproofing and 12 hours of playtime." },
  { id: "p4",  name: "Stride Running Shoes", category: "Fashion", price: 98000, oldPrice: 125000, rating: 4.6, reviews: 407, stock: 22, art: "shoe", hue: 145,
    description: "Lightweight breathable mesh upper with a responsive foam sole. Built for daily miles and weekend races." },
  { id: "p5",  name: "Nomad Leather Backpack", category: "Fashion", price: 175000, rating: 4.8, reviews: 156, stock: 6, art: "bag", hue: 28,
    description: "Full-grain leather backpack with a padded 15\" laptop sleeve, hidden pocket and lifetime stitching guarantee." },
  { id: "p6",  name: "Classic Denim Jacket", category: "Fashion", price: 72000, rating: 4.4, reviews: 233, stock: 18, art: "shirt", hue: 218,
    description: "A timeless mid-wash denim jacket cut from organic cotton, with a relaxed fit that layers over anything." },
  { id: "p7",  name: "Glow Desk Lamp", category: "Home", price: 38000, rating: 4.2, reviews: 141, stock: 31, art: "lamp", hue: 46,
    description: "Dimmable LED desk lamp with three colour temperatures, a USB charging port and a flexible arm." },
  { id: "p8",  name: "Terra Ceramic Mug Set", category: "Home", price: 32000, rating: 4.9, reviews: 88, stock: 25, art: "mug", hue: 340,
    description: "Set of four hand-glazed stoneware mugs. Microwave and dishwasher safe, each holds 350ml." },
  { id: "p9",  name: "Verde Indoor Plant Pot", category: "Home", price: 24000, oldPrice: 30000, rating: 4.5, reviews: 64, stock: 0, art: "plant", hue: 120,
    description: "Matte ceramic planter with a bamboo saucer and drainage hole. Fits plants up to 20cm wide." },
  { id: "p10", name: "Radiance Face Serum", category: "Beauty", price: 28000, rating: 4.6, reviews: 276, stock: 50, art: "bottle", hue: 300,
    description: "Vitamin C and hyaluronic acid serum that brightens and hydrates. Fragrance free and suitable for all skin types." },
  { id: "p11", name: "Bloom Eau de Parfum", category: "Beauty", price: 85000, rating: 4.4, reviews: 119, stock: 12, art: "perfume", hue: 322,
    description: "A floral fragrance with notes of jasmine, pear and soft musk. 50ml glass bottle." },
  { id: "p12", name: "Core Yoga Mat", category: "Sports", price: 45000, rating: 4.7, reviews: 352, stock: 27, art: "mat", hue: 170,
    description: "6mm non-slip natural rubber mat with alignment lines. Comes with a carry strap." },
  { id: "p13", name: "Iron Grip Dumbbells", category: "Sports", price: 70000, rating: 4.5, reviews: 97, stock: 8, art: "dumbbell", hue: 0,
    description: "Pair of 5kg hex dumbbells with knurled chrome handles and rubber-coated heads that protect your floor." },
  { id: "p14", name: "Hydro Steel Bottle", category: "Sports", price: 22000, rating: 4.8, reviews: 610, stock: 64, art: "flask", hue: 190,
    description: "Double-wall insulated bottle keeps drinks cold for 24 hours or hot for 12. 750ml, leak-proof lid." },
  { id: "p15", name: "Lens Pro Camera", category: "Electronics", price: 890000, oldPrice: 990000, rating: 4.9, reviews: 74, stock: 4, art: "camera", hue: 230,
    description: "24MP mirrorless camera with 4K video, in-body stabilisation and a kit 18-55mm lens." },
  { id: "p16", name: "Shade Sunglasses", category: "Fashion", price: 48000, rating: 4.3, reviews: 182, stock: 35, art: "glasses", hue: 36,
    description: "Polarised UV400 lenses in a lightweight acetate frame. Includes a hard case and cleaning cloth." }
];
