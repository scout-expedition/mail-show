/**
 * Apply supabase/migrations/*.sql files to the DATABASE_URL in order.
 * Run: pnpm db:migrate
 *
 * Local databases only: refuses any non-local host, with no override. It has no
 * history table and no rollback, and replays every migration from the start, so
 * it is not safe against a populated database. Prefer `supabase db reset`. To
 * apply one migration elsewhere, use scripts/apply-migration-file.ts.
 */
import fs from "node:fs";
import path from "node:path";
import postgres from "postgres";
import { assertLocalDb } from "./lib/assert-local-db";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error(
      "DATABASE_URL not set. Copy .env.local.example → .env.local and fill it in."
    );
    process.exit(1);
  }

  console.log(`Target host: ${assertLocalDb(url)}`);

  const dir = path.resolve(process.cwd(), "supabase", "migrations");
  const files = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .sort();

  const sql = postgres(url, { prepare: false });
  try {
    for (const file of files) {
      const fullPath = path.join(dir, file);
      const contents = fs.readFileSync(fullPath, "utf-8");
      process.stdout.write(`Applying ${file}… `);
      await sql.unsafe(contents);
      process.stdout.write("ok\n");
    }

    const seedPath = path.resolve(process.cwd(), "supabase", "seed.sql");
    if (fs.existsSync(seedPath)) {
      process.stdout.write("Seeding… ");
      await sql.unsafe(fs.readFileSync(seedPath, "utf-8"));
      process.stdout.write("ok\n");
    }
  } finally {
    await sql.end();
  }
}

main().catch((err) => {
  console.error(err?.message ?? err);
  process.exit(1);
});
