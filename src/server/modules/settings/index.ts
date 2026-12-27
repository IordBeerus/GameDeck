import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/server/db";

export const LANGUAGES = [
  { code: "en", label: "English" },
  { code: "es", label: "Español" },
  { code: "fr", label: "Français" },
  { code: "de", label: "Deutsch" },
] as const;

export const settingsSchema = z
  .object({
    theme: z.enum(["dark", "midnight", "high-contrast"]),
    density: z.enum(["comfortable", "compact"]),
    language: z.enum(["en", "es", "fr", "de"]),
    masterVolume: z.number().int().min(0).max(100),
    muteInBackground: z.boolean(),
    reducedMotion: z.enum(["system", "on", "off"]),
    fontScale: z.number().int().min(90).max(130),
    underlineLinks: z.boolean(),
    defaultLibraryView: z.enum(["grid", "list"]),
    hoverPreviews: z.boolean(),
    notificationPrefs: z.object({
      friendRequests: z.boolean(),
      messages: z.boolean(),
      replies: z.boolean(),
      wishlist: z.boolean(),
      gameUpdates: z.boolean(),
      reviewVotes: z.boolean(),
    }),
    playerPrefs: z.object({
      autoFullscreen: z.boolean(),
      showFps: z.boolean(),
      pauseOnBlur: z.boolean(),
      confirmExit: z.boolean(),
      touchControls: z.enum(["auto", "always", "never"]),
    }),
  })
  .partial();

export type SettingsPatch = z.infer<typeof settingsSchema>;

export const DEFAULT_SETTINGS = {
  theme: "dark",
  density: "comfortable",
  language: "en",
  masterVolume: 80,
  muteInBackground: true,
  reducedMotion: "system",
  fontScale: 100,
  underlineLinks: false,
  defaultLibraryView: "grid",
  hoverPreviews: true,
  notificationPrefs: { friendRequests: true, messages: true, replies: true, wishlist: true, gameUpdates: true, reviewVotes: false },
  playerPrefs: { autoFullscreen: false, showFps: false, pauseOnBlur: true, confirmExit: false, touchControls: "auto" },
} as const;

export type ClientSettings = {
  theme: string;
  density: string;
  language: string;
  masterVolume: number;
  muteInBackground: boolean;
  reducedMotion: string;
  fontScale: number;
  underlineLinks: boolean;
  defaultLibraryView: string;
  hoverPreviews: boolean;
  notificationPrefs: typeof DEFAULT_SETTINGS.notificationPrefs | Record<string, boolean>;
  playerPrefs: { autoFullscreen: boolean; showFps: boolean; pauseOnBlur: boolean; confirmExit: boolean; touchControls: string };
};

export function toClientSettings(row: typeof schema.userSettings.$inferSelect | null | undefined): ClientSettings {
  if (!row) return { ...DEFAULT_SETTINGS, notificationPrefs: { ...DEFAULT_SETTINGS.notificationPrefs }, playerPrefs: { ...DEFAULT_SETTINGS.playerPrefs } };
  const { userId: _u, updatedAt: _t, ...rest } = row;
  return { ...rest, playerPrefs: { ...DEFAULT_SETTINGS.playerPrefs, ...rest.playerPrefs }, notificationPrefs: { ...DEFAULT_SETTINGS.notificationPrefs, ...rest.notificationPrefs } };
}

export async function updateSettings(userId: string, patch: SettingsPatch) {
  const existing = await db.query.userSettings.findFirst({ where: eq(schema.userSettings.userId, userId) });
  const merged = {
    ...patch,
    ...(patch.notificationPrefs ? { notificationPrefs: { ...(existing?.notificationPrefs ?? DEFAULT_SETTINGS.notificationPrefs), ...patch.notificationPrefs } } : {}),
    ...(patch.playerPrefs ? { playerPrefs: { ...(existing?.playerPrefs ?? DEFAULT_SETTINGS.playerPrefs), ...patch.playerPrefs } } : {}),
  };
  const [row] = await db
    .insert(schema.userSettings)
    .values({ userId, ...merged })
    .onConflictDoUpdate({ target: schema.userSettings.userId, set: merged })
    .returning();
  return toClientSettings(row);
}

export const profileSchema = z.object({
  name: z.string().trim().min(1, "Display name is required").max(40).optional(),
  bio: z.string().max(600).optional(),
  image: z.string().max(300).nullable().optional(),
  profileVisibility: z.enum(["public", "friends", "private"]).optional(),
  libraryVisibility: z.enum(["public", "friends", "private"]).optional(),
  showCurrentlyPlaying: z.boolean().optional(),
  allowMessagesFrom: z.enum(["public", "friends", "private"]).optional(),
});

export async function updateProfile(userId: string, patch: z.infer<typeof profileSchema>) {
  if (patch.image && !/^\/media\/uploads\/avatars\/[\w-]+\.(png|jpg|webp)$|^preset:[a-z0-9-]+$/.test(patch.image)) {
    throw new Error("Invalid avatar");
  }
  const [u] = await db.update(schema.user).set(patch).where(eq(schema.user.id, userId)).returning();
  return u;
}
