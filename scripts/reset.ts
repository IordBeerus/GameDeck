import "./load-env";
import { pool } from "../src/server/db";

// Drops every GameDeck table (development only).
async function main() {
  if (process.env.NODE_ENV === "production" && process.env.ALLOW_RESET !== "true") {
    throw new Error("Refusing to reset a production database (set ALLOW_RESET=true to override).");
  }
  await pool.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public; DROP SCHEMA IF EXISTS drizzle CASCADE;");
  console.log("Database reset.");
  await pool.end();
}

main().catch(async (err) => {
  console.error(err);
  await pool.end();
  process.exit(1);
});
