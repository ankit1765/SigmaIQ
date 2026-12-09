import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";

const databaseUrl = process.env.DATABASE_URL?.trim() ?? "";

/** Absolute on-disk PGlite directory — never in-memory when DATABASE_URL is unset. */
export const PGLITE_DATA_DIR = path.resolve(process.cwd(), ".pglite");

type DbGlobals = {
  __sigmaiqDbPool?: pg.Pool;
  __sigmaiqPglite?: Promise<PGlite>;
};

const g = globalThis as typeof globalThis & DbGlobals;

export async function sql<T = Record<string, unknown>>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  if (databaseUrl !== "") {
    g.__sigmaiqDbPool ??= new pg.Pool({ connectionString: databaseUrl, max: 5 });
    return (await g.__sigmaiqDbPool.query(text, params)).rows as T[];
  }

  // HMR-safe singleton: one PGlite per Node process, always persisted to disk.
  g.__sigmaiqPglite ??= startLocal().catch((error: unknown) => {
    g.__sigmaiqPglite = undefined;
    throw error;
  });
  return (await (await g.__sigmaiqPglite).query<T>(text, params)).rows;
}

async function startLocal(): Promise<PGlite> {
  // Explicit dataDir — never pass undefined (that is in-memory).
  const db = new PGlite(PGLITE_DATA_DIR);
  try {
    await db.exec(
      "create table if not exists schema_migrations (name text primary key)",
    );
    const done = new Set(
      (
        await db.query<{ name: string }>("select name from schema_migrations")
      ).rows.map((r) => r.name),
    );
    const files = (await readdir("migrations").catch(() => []))
      .filter((f) => f.endsWith(".sql"))
      .sort();
    for (const file of files.filter((f) => !done.has(f))) {
      const migration = await readFile(`migrations/${file}`, "utf8");
      await db.transaction(async (tx) => {
        await tx.exec(migration);
        await tx.query("insert into schema_migrations (name) values ($1)", [file]);
      });
    }
    return db;
  } catch (error) {
    await db.close().catch(() => undefined);
    throw error;
  }
}
