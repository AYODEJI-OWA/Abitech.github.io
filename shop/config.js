// Backend settings. Leave both values empty to run the shop in demo mode
// (sample products, no real payments).
//
// Find them in Supabase: Project Settings > API.
// The anon / publishable key is meant to be public; row level security
// controls what it can do. NEVER put the service role key or your Paystack
// secret key in this file.
window.BACKEND = {
  supabaseUrl: "",     // e.g. "https://abcdefgh.supabase.co"
  supabaseAnonKey: ""  // e.g. "sb_publishable_..." or the legacy "eyJ..." anon key
};
