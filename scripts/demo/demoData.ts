/**
 * Demo shop for the Experian walkthrough video. Clearly fake: "Demo Smog Station (sample)".
 *   tsx scripts/demo/demoData.ts seed     # create tenant + owner
 *   tsx scripts/demo/demoData.ts otp CODE # set the pending sign-in code (after the UI asked for one)
 *   tsx scripts/demo/demoData.ts clean    # delete everything the demo created
 */
import "dotenv/config";
import crypto from "crypto";
import mysql from "mysql2/promise";

export const DEMO_SLUG = "sk-demo-video";
export const DEMO_EMAIL = "demo.owner@starkeeper.demo";

async function db() {
  return mysql.createConnection({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 4000),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    ssl: process.env.DB_SSL === "false" ? undefined : { minVersion: "TLSv1.2" },
  });
}

async function clean(conn: mysql.Connection) {
  await conn.query("DELETE FROM tenants WHERE slug = ?", [DEMO_SLUG]);
  await conn.query("DELETE FROM otp_codes WHERE email = ?", [DEMO_EMAIL]);
  await conn.query("DELETE FROM auth_attempts WHERE subject = ?", [DEMO_EMAIL]);
  await conn.query("DELETE FROM users WHERE email = ?", [DEMO_EMAIL]);
}

async function main() {
  const [cmd, arg] = process.argv.slice(2);
  const conn = await db();
  try {
    if (cmd === "clean") {
      await clean(conn);
      console.log("✅ Demo data removed.");
    } else if (cmd === "seed") {
      await clean(conn);
      const [t] = await conn.query<mysql.ResultSetHeader>(
        `INSERT INTO tenants (slug, name, status, timezone, service_mode) VALUES (?, 'Demo Inspection Station (sample)', 'active', 'America/Los_Angeles', 'safety')`,
        [DEMO_SLUG],
      );
      const [u] = await conn.query<mysql.ResultSetHeader>(
        `INSERT INTO users (email, first_name, last_name, status) VALUES (?, 'Dana', 'Demo', 'active')`,
        [DEMO_EMAIL],
      );
      await conn.query(`INSERT INTO tenant_memberships (tenant_id, user_id, role, status) VALUES (?, ?, 'owner', 'active')`, [
        t.insertId,
        u.insertId,
      ]);
      console.log(`✅ Demo tenant ${t.insertId}, owner ${DEMO_EMAIL}`);
    } else if (cmd === "otp") {
      const hash = crypto.createHash("sha256").update(String(arg)).digest("hex");
      const [r] = await conn.query<mysql.ResultSetHeader>(
        `UPDATE otp_codes SET code_hash = ? WHERE email = ? AND consumed_at IS NULL ORDER BY id DESC LIMIT 1`,
        [hash, DEMO_EMAIL],
      );
      if (!r.affectedRows) throw new Error("No pending code for the demo owner.");
      console.log("✅ Code set.");
    } else throw new Error("Usage: seed | otp CODE | clean");
  } finally {
    await conn.end();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
