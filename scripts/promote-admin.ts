/** Usage: npm run admin:promote -- user@example.com */
import "./load-env";
import { eq } from "drizzle-orm";
import { db, pool, schema } from "../src/server/db";

async function main() {
  const email = process.argv[2]?.toLowerCase();
  if (!email) throw new Error("Usage: npm run admin:promote -- user@example.com");
  const [u] = await db.update(schema.user).set({ role: "admin" }).where(eq(schema.user.email, email)).returning();
  console.log(u ? `${u.email} (@${u.username}) is now an administrator.` : `No account with email ${email}.`);
  await pool.end();
}
main().catch(async (e) => {
  console.error(e.message);
  await pool.end();
  process.exit(1);
});
