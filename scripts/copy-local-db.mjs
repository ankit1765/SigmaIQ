// Copies the local PGlite database (./.pglite) into a hosted Postgres so a deployment starts with the same data.
// Stop `npm run dev` first: PGlite allows one process at a time.
//
//   DATABASE_URL="postgres://..." node scripts/copy-local-db.mjs
//
// Add --dry-run to count rows without touching the target. Set SIGMAIQ_PGLITE_DIR to read a different folder.
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";

const dryRun = process.argv.includes("--dry-run");
const target = process.env.DATABASE_URL_UNPOOLED?.trim() || process.env.DATABASE_URL?.trim() || "";
if (!dryRun && !target) throw new Error("Set DATABASE_URL to the hosted Postgres connection string.");

// Parents before children, so foreign keys hold. Tables that are only caches or bookkeeping are skipped.
const TABLES = [
  "users", "listings", "appointments", "activity_events", "favourites", "buyer_reports",
  "buyer_report_notes", "listing_snapshots", "listing_photo_notes", "seller_reports", "buyer_common_homes", "app_meta",
];
// Created by the app on first use rather than by a migration.
const PHOTO_NOTES_DDL = `create table if not exists listing_photo_notes (
  photo_id text primary key,
  listing_id text not null,
  photo_index integer not null,
  source_url text not null,
  area text not null default '',
  description text not null,
  confirmed jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
)`;

const local = new PGlite(path.resolve(process.env.SIGMAIQ_PGLITE_DIR || ".pglite"));
const remote = dryRun ? null : new pg.Client({ connectionString: target });

try {
  if (remote) {
    await remote.connect();
    await remote.query("select pg_advisory_lock(7272741)");
    await remote.query("create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())");
    const done = new Set((await remote.query("select name from schema_migrations")).rows.map((row) => row.name));
    for (const file of (await readdir("migrations")).filter((name) => name.endsWith(".sql")).sort()) {
      if (done.has(file)) continue;
      await remote.query("begin");
      await remote.query(await readFile(`migrations/${file}`, "utf8"));
      await remote.query("insert into schema_migrations (name) values ($1)", [file]);
      await remote.query("commit");
      console.log(`migrated ${file}`);
    }
    await remote.query(PHOTO_NOTES_DDL);
    const existing = (await remote.query("select table_name from information_schema.tables where table_schema = 'public'")).rows.map((row) => row.table_name);
    const present = TABLES.filter((table) => existing.includes(table));
    await remote.query(`truncate ${present.map((table) => `"${table}"`).join(", ")} restart identity cascade`);
  }

  for (const table of TABLES) {
    const exists = (await local.query("select 1 from information_schema.tables where table_schema = 'public' and table_name = $1", [table])).rows.length;
    if (!exists) { console.log(`${table}: not in the local database, skipped`); continue; }
    let columns = (await local.query(
      "select column_name, data_type from information_schema.columns where table_schema = 'public' and table_name = $1 order by ordinal_position", [table],
    )).rows;
    if (remote) {
      // Skip leftover local-only columns that the migrations no longer define.
      const known = new Set((await remote.query(
        "select column_name from information_schema.columns where table_schema = 'public' and table_name = $1", [table],
      )).rows.map((row) => row.column_name));
      const dropped = columns.filter((column) => !known.has(column.column_name)).map((column) => column.column_name);
      if (dropped.length) console.log(`${table}: skipping columns not in the hosted schema: ${dropped.join(", ")}`);
      columns = columns.filter((column) => known.has(column.column_name));
    }
    const rows = (await local.query(`select * from "${table}"`)).rows;
    console.log(`${table}: ${rows.length} rows`);
    if (!remote || !rows.length) continue;

    const names = columns.map((column) => `"${column.column_name}"`).join(", ");
    const size = Math.max(1, Math.min(200, Math.floor(60000 / columns.length)));
    for (let start = 0; start < rows.length; start += size) {
      const batch = rows.slice(start, start + size);
      const values = [];
      const placeholders = batch.map((row, rowIndex) => `(${columns.map((column, columnIndex) => {
        let value = row[column.column_name];
        if (value !== null && value !== undefined) {
          if (column.data_type === "jsonb" || column.data_type === "json") value = JSON.stringify(value);
          else if (typeof value === "bigint") value = value.toString();
        }
        values.push(value ?? null);
        return `$${rowIndex * columns.length + columnIndex + 1}`;
      }).join(", ")})`).join(", ");
      await remote.query(`insert into "${table}" (${names}) values ${placeholders}`, values);
    }
  }

  if (remote) {
    await remote.query("select setval(pg_get_serial_sequence('activity_events', 'id'), coalesce((select max(id) from activity_events), 1))");
    // Tells the deployed app the data is already seeded, so it never re-seeds from files it does not have.
    await remote.query("insert into app_meta (key, value) values ('seed_frozen', '1') on conflict (key) do update set value = '1'");
    console.log("Done. The hosted database now matches the local one.");
  } else {
    console.log("Dry run: nothing was written.");
  }
} finally {
  await remote?.end().catch(() => undefined);
  await local.close().catch(() => undefined);
}
