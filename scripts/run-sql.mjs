// Fenrix — apply a .sql file (or several) directly to the Supabase Postgres DB.
//
// Requires SUPABASE_DB_URL in .env.local (Supabase → Settings → Database →
// Connection string → URI). This connects with full DB privileges, bypassing
// RLS entirely — only ever point it at trusted migration files in supabase/.
//
// Usage:
//   node scripts/run-sql.mjs supabase/demo-seed-fixtures.sql
//   node scripts/run-sql.mjs supabase/phase-h-scorer-events.sql supabase/demo-roles.sql

import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import pg from "pg";

function loadEnv() {
  const env = { ...process.env };
  try {
    const raw = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
    for (const line of raw.split("\n")) {
      const m = line.match(/^\s*([\w.]+)\s*=\s*(.*)\s*$/);
      if (m && !env[m[1]]) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
  } catch { /* rely on shell env */ }
  return env;
}

const env = loadEnv();
const connectionString = env.SUPABASE_DB_URL;

if (!connectionString) {
  console.error("✗ SUPABASE_DB_URL not set (expected in .env.local).");
  process.exit(1);
}

const files = process.argv.slice(2);
if (files.length === 0) {
  console.error("Usage: node scripts/run-sql.mjs <file.sql> [file2.sql ...]");
  process.exit(1);
}

// Supabase issues its own root CA ("Supabase Root 2021 CA") for direct Postgres
// connections rather than chaining to a public CA in Node's default trust
// store. Pin that certificate explicitly so we get real verification (not
// rejectUnauthorized:false, which would accept ANY certificate).
const caPath = fileURLToPath(new URL("./_supabase-ca.crt", import.meta.url));
const ssl = existsSync(caPath) ? { ca: readFileSync(caPath, "utf8") } : true;
const client = new pg.Client({ connectionString, ssl });

async function main() {
  await client.connect();
  for (const file of files) {
    console.log(`\n→ Running ${file}`);
    const sql = readFileSync(file, "utf8");
    try {
      const result = await client.query(sql);
      // Multi-statement files return an array of results; show the last SELECT if any.
      const results = Array.isArray(result) ? result : [result];
      const last = results[results.length - 1];
      if (last?.rows?.length) {
        console.table(last.rows);
      }
      console.log(`✓ ${file} applied.`);
    } catch (err) {
      console.error(`✗ ${file} failed:`, err.message);
      process.exitCode = 1;
    }
  }
  await client.end();
}

main();
