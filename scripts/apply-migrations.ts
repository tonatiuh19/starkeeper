/**
 * Apply pending database/migrations/*.sql to TiDB.
 * Records each filename in schema_migrations. Safe to re-run.
 */
import "dotenv/config";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import mysql from "mysql2/promise";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dir = path.join(root, "database", "migrations");

function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

async function main() {
  const conn = await mysql.createConnection({
    host: requireEnv("DB_HOST"),
    port: Number(requireEnv("DB_PORT")),
    user: requireEnv("DB_USER"),
    password: requireEnv("DB_PASSWORD"),
    ssl: process.env.DB_SSL === "false" ? undefined : { minVersion: "TLSv1.2" },
    multipleStatements: true,
    connectTimeout: 20_000,
  });

  const database = requireEnv("DB_NAME").replace(/[^a-zA-Z0-9_]/g, "");
  await conn.query(`CREATE DATABASE IF NOT EXISTS \`${database}\``);
  await conn.query(`USE \`${database}\``);

  try {
    await conn.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        filename VARCHAR(255) NOT NULL,
        applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (filename)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    const files = fs
      .readdirSync(dir)
      .filter((name) => name.endsWith(".sql"))
      .sort();

    for (const file of files) {
      const [rows] = await conn.query<mysql.RowDataPacket[]>(
        "SELECT filename FROM schema_migrations WHERE filename = ? LIMIT 1",
        [file],
      );
      if (rows.length) {
        console.log(`⏭  ${file} already applied`);
        continue;
      }
      const sql = fs.readFileSync(path.join(dir, file), "utf8");
      console.log(`▶  Applying ${file}`);
      await conn.query(sql);
      await conn.query("INSERT INTO schema_migrations (filename) VALUES (?)", [file]);
      console.log(`✅ ${file}`);
    }
    console.log("\n🎉 Migrations up to date.");
  } finally {
    await conn.end().catch(() => undefined);
  }
}

main().catch((error) => {
  console.error(`\n❌ Migration failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
