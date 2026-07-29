// Fenrix — data access via the Supabase REST API (service role).
//
// The direct Postgres host (db.<ref>.supabase.co) is IPv6-only and is not
// routable from every machine; the REST endpoint is IPv4 and always reachable.
// This covers SELECT/INSERT/UPDATE/DELETE. It CANNOT run DDL — schema changes
// still need psql / the Supabase SQL editor.
//
// Usage:
//   node scripts/rest.mjs get "seasons?select=id,name&order=name"
//   node scripts/rest.mjs patch "seasons?id=eq.<uuid>" '{"name":"X"}'
//   node scripts/rest.mjs post "teams" '{"name":"Orion",...}'
//   node scripts/rest.mjs del  "matches?id=eq.<uuid>"
import { readFileSync } from "node:fs";

function loadEnv() {
  const env = { ...process.env };
  try {
    const raw = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
    for (const line of raw.split("\n")) {
      const m = line.match(/^\s*([\w.]+)\s*=\s*(.*)\s*$/);
      if (m && !env[m[1]]) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
  } catch {}
  return env;
}

const env = loadEnv();
const BASE = (env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/$/, "");
const KEY = env.SUPABASE_SERVICE_ROLE_KEY;
if (!BASE || !KEY) {
  console.error("✗ NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY missing.");
  process.exit(1);
}

export async function rest(method, path, body, extraHeaders = {}) {
  const res = await fetch(`${BASE}/rest/v1/${path}`, {
    method,
    headers: {
      apikey: KEY,
      Authorization: `Bearer ${KEY}`,
      "Content-Type": "application/json",
      Prefer: method === "POST" || method === "PATCH" ? "return=representation" : "",
      ...extraHeaders,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let parsed;
  try { parsed = text ? JSON.parse(text) : null; } catch { parsed = text; }
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}: ${text}`);
  return parsed;
}

const [, , verb, path, payload] = process.argv;
if (verb) {
  const map = { get: "GET", post: "POST", patch: "PATCH", del: "DELETE" };
  const method = map[verb];
  if (!method) { console.error(`Unknown verb "${verb}"`); process.exit(1); }
  rest(method, path, payload ? JSON.parse(payload) : undefined)
    .then((r) => console.log(JSON.stringify(r, null, 2)))
    .catch((e) => { console.error("✗", e.message); process.exit(1); });
}
