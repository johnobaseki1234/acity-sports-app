// Supabase URL and anon key are ASCII-only (a JWT / https URL). If a value is
// pasted into an env dashboard with a stray invisible/Unicode character, the
// browser fetch throws "String contains non ISO-8859-1 code point" when the key
// is sent as an Authorization header. Strip anything outside printable ASCII so
// a corrupted paste can never break auth requests.
const clean = (v: string | undefined): string =>
  (v ?? "").replace(/[^\x20-\x7E]/g, "").trim();

export const SUPABASE_URL = clean(process.env.NEXT_PUBLIC_SUPABASE_URL);
export const SUPABASE_ANON_KEY = clean(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
