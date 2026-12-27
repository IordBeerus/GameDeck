import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { eq } from "drizzle-orm";
import { db, schema } from "./db";
import { env } from "./env";

export const USERNAME_RE = /^[a-z0-9_]{3,24}$/;
const RESERVED = new Set(["admin", "administrator", "gamedeck", "support", "moderator", "system", "settings", "me", "guest", "deleted"]);

export const auth = betterAuth({
  appName: "GameDeck",
  baseURL: process.env.BETTER_AUTH_URL ?? env.appUrl,
  secret: env.authSecret || (env.isProd ? undefined : "dev-only-insecure-secret-change-me"),
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: { user: schema.user, session: schema.session, account: schema.account, verification: schema.verification },
  }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    maxPasswordLength: 128,
    autoSignIn: true,
  },
  session: {
    expiresIn: 60 * 60 * 24 * 30, // 30 days
    updateAge: 60 * 60 * 24, // refresh expiry daily
    cookieCache: { enabled: true, maxAge: 60 * 5 },
  },
  user: {
    additionalFields: {
      username: { type: "string", required: true, input: true },
      role: { type: "string", required: false, input: false, defaultValue: "user" },
    },
    deleteUser: { enabled: true },
  },
  rateLimit: { enabled: env.isProd, window: 60, max: 100 },
  advanced: { cookiePrefix: "gamedeck" },
  databaseHooks: {
    user: {
      create: {
        before: async (u) => {
          const username = String((u as { username?: string }).username ?? "").trim().toLowerCase();
          if (!USERNAME_RE.test(username)) {
            throw new APIError("BAD_REQUEST", { message: "Username must be 3–24 characters: lowercase letters, numbers or underscores." });
          }
          if (RESERVED.has(username)) throw new APIError("BAD_REQUEST", { message: "That username is reserved." });
          const taken = await db.query.user.findFirst({ where: eq(schema.user.username, username) });
          if (taken) throw new APIError("BAD_REQUEST", { message: "That username is already taken." });
          const name = String(u.name ?? "").trim().slice(0, 40) || username;
          const role = env.adminEmail && u.email.toLowerCase() === env.adminEmail.toLowerCase() ? "admin" : "user";
          return { data: { ...u, name, username, role } };
        },
        after: async (u) => {
          await db.insert(schema.userSettings).values({ userId: u.id }).onConflictDoNothing();
        },
      },
    },
  },
  plugins: [nextCookies()],
});

export type AuthSession = typeof auth.$Infer.Session;
