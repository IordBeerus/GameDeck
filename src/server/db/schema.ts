import { relations, sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  customType,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  real,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

/* ───────────────────────────── helpers ───────────────────────────── */

const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

const tsvector = customType<{ data: string }>({ dataType: () => "tsvector" });

/* ───────────────────────────── enums ───────────────────────────── */

export const userRole = pgEnum("user_role", ["user", "admin"]);
export const visibility = pgEnum("visibility", ["public", "friends", "private"]);
export const gameStatus = pgEnum("game_status", ["discovered", "pending_review", "approved", "rejected", "delisted"]);
export const gameKind = pgEnum("game_kind", ["html5", "retro"]);
export const launchStatus = pgEnum("launch_status", ["unknown", "ok", "failed", "unsupported"]);
export const buildStatus = pgEnum("build_status", ["pending", "installing", "installed", "failed"]);
export const assetKind = pgEnum("asset_kind", ["cover", "banner", "screenshot", "logo", "video"]);
export const sessionStatus = pgEnum("play_session_status", ["active", "ended", "failed"]);
export const friendRequestStatus = pgEnum("friend_request_status", ["pending", "accepted", "declined", "cancelled"]);
export const jobStatus = pgEnum("job_status", ["queued", "running", "succeeded", "failed", "cancelled"]);
export const reportStatus = pgEnum("report_status", ["open", "resolved", "dismissed"]);
export const reportTarget = pgEnum("report_target", ["review", "discussion", "reply", "screenshot", "user", "message"]);

/* ───────────────────────────── auth (Better Auth) ───────────────────────────── */

export const user = pgTable(
  "user",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(), // display name
    email: text("email").notNull().unique(),
    emailVerified: boolean("email_verified").notNull().default(false),
    image: text("image"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    // GameDeck profile fields
    username: text("username").notNull().unique(),
    bio: text("bio").notNull().default(""),
    role: userRole("role").notNull().default("user"),
    profileVisibility: visibility("profile_visibility").notNull().default("public"),
    libraryVisibility: visibility("library_visibility").notNull().default("public"),
    showCurrentlyPlaying: boolean("show_currently_playing").notNull().default(true),
    allowMessagesFrom: visibility("allow_messages_from").notNull().default("friends"),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
  },
  (t) => [index("user_last_seen_idx").on(t.lastSeenAt)],
);

export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    token: text("token").notNull().unique(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (t) => [index("session_user_idx").on(t.userId)],
);

export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
    scope: text("scope"),
    password: text("password"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("account_user_idx").on(t.userId)],
);

export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/* ───────────────────────────── catalog ───────────────────────────── */

export type Contributor = { login: string | null; name: string | null; contributions: number; avatarUrl: string | null; profileUrl: string | null };
export type ReleaseInfo = { tag: string; name: string | null; publishedAt: string | null; body: string; url: string | null; assets: { name: string; size: number; url: string }[] };
export type Classification = {
  kind: "html5" | "retro" | null;
  platform: "web" | "nes" | "gb" | "gbc" | null;
  adapter: string;
  confidence: number;
  signals: string[];
  unsupportedReason: string | null;
  build: LaunchConfig | null;
};
export type LicenseCheck = {
  spdx: string | null;
  source: "github" | "file" | "admin" | "none";
  permitsRedistribution: boolean;
  requiresNotice: boolean;
  notes: string[];
};

export const repository = pgTable(
  "repository",
  {
    id: id(),
    githubId: bigint("github_id", { mode: "number" }).unique(),
    fullName: text("full_name").notNull().unique(),
    owner: text("owner").notNull(),
    ownerType: text("owner_type"),
    name: text("name").notNull(),
    description: text("description"),
    htmlUrl: text("html_url").notNull(),
    homepage: text("homepage"),
    language: text("language"),
    topics: text("topics").array().notNull().default(sql`'{}'::text[]`),
    licenseSpdx: text("license_spdx"),
    licenseName: text("license_name"),
    licenseCheck: jsonb("license_check").$type<LicenseCheck>(),
    licenseText: text("license_text"),
    stars: integer("stars"),
    forks: integer("forks"),
    watchers: integer("watchers"),
    openIssues: integer("open_issues"),
    defaultBranch: text("default_branch"),
    hasPages: boolean("has_pages"),
    archived: boolean("archived").notNull().default(false),
    ghCreatedAt: timestamp("gh_created_at", { withTimezone: true }),
    pushedAt: timestamp("pushed_at", { withTimezone: true }),
    readme: text("readme"),
    readmePath: text("readme_path"),
    contributors: jsonb("contributors").$type<Contributor[]>(),
    releases: jsonb("releases").$type<ReleaseInfo[]>(),
    classification: jsonb("classification").$type<Classification>(),
    discoveredVia: text("discovered_via"),
    etag: text("etag"),
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
    syncError: text("sync_error"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("repository_pushed_idx").on(t.pushedAt), index("repository_synced_idx").on(t.lastSyncedAt)],
);

export type LaunchConfig =
  | { type: "html5"; ref: string; path: string; entry: string; /** URL prefix the build expects to be served under, e.g. "/breaklock/" for a GitHub Pages project site. */ basePath?: string; /** Set for Unity WebGL exports; their Build/*.gz and *.br files are unpacked when installed. */ engine?: "unity"; /** A single hosted HTML file to install as index.html, for builds that are one page in a shared repository (gn-math). */ sourceUrl?: string }
  | { type: "rom"; system: "nes" | "gb" | "gbc"; source: "repo"; ref: string; path: string }
  | { type: "rom"; system: "nes" | "gb" | "gbc"; source: "release"; tag: string; asset: string; url?: string };

export type Controls = { source: "readme" | "curated" | "emulator"; items: { action: string; keys: string }[]; notes?: string };
export type BrowserCompat = { webgl: boolean; wasm: boolean; audio: boolean; touch: boolean; gamepad: boolean; keyboard: boolean; mouse: boolean };

export const game = pgTable(
  "game",
  {
    id: id(),
    slug: text("slug").notNull().unique(),
    repositoryId: text("repository_id")
      .notNull()
      .unique()
      .references(() => repository.id, { onDelete: "cascade" }),
    status: gameStatus("status").notNull().default("discovered"),
    kind: gameKind("kind").notNull().default("html5"),
    platform: text("platform").notNull().default("web"), // web | nes | gb | gbc
    title: text("title").notNull(),
    shortDescription: text("short_description").notNull().default(""),
    description: text("description").notNull().default(""), // sanitized HTML rendered from README
    developer: text("developer").notNull(),
    developerUrl: text("developer_url"),
    adapter: text("adapter").notNull().default("none"), // html5-static | unity-webgl | nes-jsnes | gb-wasmboy | none
    launchConfig: jsonb("launch_config").$type<LaunchConfig | null>(),
    launchStatus: launchStatus("launch_status").notNull().default("unknown"),
    launchCheckedAt: timestamp("launch_checked_at", { withTimezone: true }),
    launchError: text("launch_error"),
    controls: jsonb("controls").$type<Controls | null>(),
    browserCompat: jsonb("browser_compat").$type<BrowserCompat | null>(),
    offlineCapable: boolean("offline_capable").notNull().default(false),
    licenseApproved: boolean("license_approved").notNull().default(false),
    licenseNote: text("license_note"),
    attribution: text("attribution").notNull().default(""),
    releaseDate: timestamp("release_date", { withTimezone: true }),
    lastUpdatedAt: timestamp("last_updated_at", { withTimezone: true }),
    currentVersionId: text("current_version_id"),
    featuredRank: integer("featured_rank"),
    metadataLocked: boolean("metadata_locked").notNull().default(false),
    buildIdentity: text("build_identity"), // head sha / release tag of the latest known build source
    publishedAt: timestamp("published_at", { withTimezone: true }),
    reviewNotes: text("review_notes"),
    reviewedById: text("reviewed_by_id").references(() => user.id, { onDelete: "set null" }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    // denormalized, recomputed from genuine activity
    reviewCount: integer("review_count").notNull().default(0),
    positiveReviewCount: integer("positive_review_count").notNull().default(0),
    totalPlaySeconds: bigint("total_play_seconds", { mode: "number" }).notNull().default(0),
    playSessionCount: integer("play_session_count").notNull().default(0),
    search: tsvector("search").generatedAlwaysAs(
      sql`setweight(to_tsvector('english', coalesce(title, '')), 'A') || setweight(to_tsvector('english', coalesce(developer, '')), 'B') || setweight(to_tsvector('english', coalesce(short_description, '')), 'B')`,
    ),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("game_status_idx").on(t.status),
    index("game_published_idx").on(t.publishedAt),
    index("game_kind_platform_idx").on(t.kind, t.platform),
    index("game_search_idx").using("gin", t.search),
    index("game_title_trgm_idx").using("gin", sql`${t.title} gin_trgm_ops`),
  ],
);

export const gameVersion = pgTable(
  "game_version",
  {
    id: id(),
    gameId: text("game_id")
      .notNull()
      .references(() => game.id, { onDelete: "cascade" }),
    version: text("version").notNull(),
    source: text("source").notNull(), // release | tag | commit
    ref: text("ref"),
    commitSha: text("commit_sha"),
    name: text("name"),
    notes: text("notes").notNull().default(""),
    url: text("url"),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    buildStatus: buildStatus("build_status").notNull().default("pending"),
    buildDir: text("build_dir"),
    sizeBytes: bigint("size_bytes", { mode: "number" }),
    fileCount: integer("file_count"),
    manifest: jsonb("manifest").$type<{ path: string; size: number }[] | null>(),
    installedAt: timestamp("installed_at", { withTimezone: true }),
    error: text("error"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("game_version_unique").on(t.gameId, t.version), index("game_version_game_idx").on(t.gameId, t.publishedAt)],
);

export const gameAsset = pgTable(
  "game_asset",
  {
    id: id(),
    gameId: text("game_id")
      .notNull()
      .references(() => game.id, { onDelete: "cascade" }),
    kind: assetKind("kind").notNull(),
    url: text("url").notNull(),
    sourceUrl: text("source_url"),
    attribution: text("attribution").notNull().default(""),
    license: text("license"),
    width: integer("width"),
    height: integer("height"),
    position: integer("position").notNull().default(0),
    origin: text("origin").notNull().default("readme"), // readme | capture | admin | generated
    hidden: boolean("hidden").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [index("game_asset_game_idx").on(t.gameId, t.kind, t.position)],
);

export const genre = pgTable("genre", {
  id: id(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
});

export const tag = pgTable("tag", {
  id: id(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
});

export const gameGenre = pgTable(
  "game_genre",
  {
    gameId: text("game_id")
      .notNull()
      .references(() => game.id, { onDelete: "cascade" }),
    genreId: text("genre_id")
      .notNull()
      .references(() => genre.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.gameId, t.genreId] }), index("game_genre_genre_idx").on(t.genreId)],
);

export const gameTag = pgTable(
  "game_tag",
  {
    gameId: text("game_id")
      .notNull()
      .references(() => game.id, { onDelete: "cascade" }),
    tagId: text("tag_id")
      .notNull()
      .references(() => tag.id, { onDelete: "cascade" }),
    weight: real("weight").notNull().default(1),
  },
  (t) => [primaryKey({ columns: [t.gameId, t.tagId] }), index("game_tag_tag_idx").on(t.tagId)],
);

/* ───────────────────────────── library / wishlist / play ───────────────────────────── */

export const libraryEntry = pgTable(
  "library_entry",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    gameId: text("game_id")
      .notNull()
      .references(() => game.id, { onDelete: "cascade" }),
    favorite: boolean("favorite").notNull().default(false),
    hidden: boolean("hidden").notNull().default(false),
    playtimeSeconds: integer("playtime_seconds").notNull().default(0),
    lastPlayedAt: timestamp("last_played_at", { withTimezone: true }),
    lastSeenVersionId: text("last_seen_version_id"),
    addedAt: timestamp("added_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("library_user_game").on(t.userId, t.gameId), index("library_user_played_idx").on(t.userId, t.lastPlayedAt)],
);

export const collection = pgTable(
  "collection",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("collection_user_name").on(t.userId, t.name)],
);

export const collectionGame = pgTable(
  "collection_game",
  {
    collectionId: text("collection_id")
      .notNull()
      .references(() => collection.id, { onDelete: "cascade" }),
    gameId: text("game_id")
      .notNull()
      .references(() => game.id, { onDelete: "cascade" }),
    addedAt: timestamp("added_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.collectionId, t.gameId] })],
);

export const wishlistEntry = pgTable(
  "wishlist_entry",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    gameId: text("game_id")
      .notNull()
      .references(() => game.id, { onDelete: "cascade" }),
    position: integer("position").notNull().default(0),
    addedAt: timestamp("added_at", { withTimezone: true }).notNull().defaultNow(),
    // when the game was not playable at the time of wishlisting; cleared once the user is notified
    awaitingPlayable: boolean("awaiting_playable").notNull().default(false),
  },
  (t) => [uniqueIndex("wishlist_user_game").on(t.userId, t.gameId)],
);

export const playSession = pgTable(
  "play_session",
  {
    id: id(),
    userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
    guestId: text("guest_id"),
    gameId: text("game_id")
      .notNull()
      .references(() => game.id, { onDelete: "cascade" }),
    versionId: text("version_id").references(() => gameVersion.id, { onDelete: "set null" }),
    status: sessionStatus("status").notNull().default("active"),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    lastHeartbeatAt: timestamp("last_heartbeat_at", { withTimezone: true }).notNull().defaultNow(),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    durationSeconds: integer("duration_seconds").notNull().default(0),
    error: text("error"),
  },
  (t) => [
    index("play_session_user_idx").on(t.userId, t.startedAt),
    index("play_session_game_idx").on(t.gameId, t.startedAt),
    index("play_session_active_idx").on(t.status, t.lastHeartbeatAt),
  ],
);

export const gameView = pgTable(
  "game_view",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    gameId: text("game_id")
      .notNull()
      .references(() => game.id, { onDelete: "cascade" }),
    viewedAt: timestamp("viewed_at", { withTimezone: true }).notNull().defaultNow(),
    queueDismissed: boolean("queue_dismissed").notNull().default(false),
  },
  (t) => [primaryKey({ columns: [t.userId, t.gameId] }), index("game_view_user_idx").on(t.userId, t.viewedAt)],
);

/* ───────────────────────────── community ───────────────────────────── */

export const review = pgTable(
  "review",
  {
    id: id(),
    gameId: text("game_id")
      .notNull()
      .references(() => game.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    recommended: boolean("recommended").notNull(),
    body: text("body").notNull(),
    playtimeAtReview: integer("playtime_at_review").notNull().default(0),
    helpfulCount: integer("helpful_count").notNull().default(0),
    unhelpfulCount: integer("unhelpful_count").notNull().default(0),
    hidden: boolean("hidden").notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("review_game_user").on(t.gameId, t.userId), index("review_game_idx").on(t.gameId, t.createdAt)],
);

export const reviewVote = pgTable(
  "review_vote",
  {
    reviewId: text("review_id")
      .notNull()
      .references(() => review.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    helpful: boolean("helpful").notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.reviewId, t.userId] })],
);

export const discussion = pgTable(
  "discussion",
  {
    id: id(),
    gameId: text("game_id").references(() => game.id, { onDelete: "cascade" }),
    authorId: text("author_id").references(() => user.id, { onDelete: "set null" }),
    title: text("title").notNull(),
    body: text("body").notNull(),
    replyCount: integer("reply_count").notNull().default(0),
    lastActivityAt: timestamp("last_activity_at", { withTimezone: true }).notNull().defaultNow(),
    pinned: boolean("pinned").notNull().default(false),
    locked: boolean("locked").notNull().default(false),
    hidden: boolean("hidden").notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("discussion_game_idx").on(t.gameId, t.lastActivityAt), index("discussion_activity_idx").on(t.lastActivityAt)],
);

export const reply = pgTable(
  "reply",
  {
    id: id(),
    discussionId: text("discussion_id")
      .notNull()
      .references(() => discussion.id, { onDelete: "cascade" }),
    authorId: text("author_id").references(() => user.id, { onDelete: "set null" }),
    body: text("body").notNull(),
    hidden: boolean("hidden").notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("reply_discussion_idx").on(t.discussionId, t.createdAt)],
);

export const screenshot = pgTable(
  "screenshot",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    gameId: text("game_id")
      .notNull()
      .references(() => game.id, { onDelete: "cascade" }),
    filePath: text("file_path").notNull(),
    caption: text("caption").notNull().default(""),
    width: integer("width"),
    height: integer("height"),
    hidden: boolean("hidden").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [index("screenshot_game_idx").on(t.gameId, t.createdAt), index("screenshot_user_idx").on(t.userId, t.createdAt)],
);

export const activity = pgTable(
  "activity",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    type: text("type").notNull(), // library_add | played | review | discussion | reply | screenshot | friend | wishlist
    gameId: text("game_id").references(() => game.id, { onDelete: "cascade" }),
    targetId: text("target_id"),
    data: jsonb("data").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: createdAt(),
  },
  (t) => [index("activity_user_idx").on(t.userId, t.createdAt), index("activity_game_idx").on(t.gameId, t.createdAt)],
);

/** A game suggested by a signed-in user, by GitHub repository. It goes through the same checks and admin review as discovered games. */
export const gameSubmission = pgTable(
  "game_submission",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    repoFullName: text("repo_full_name").notNull(),
    note: text("note").notNull().default(""),
    status: text("status").notNull().default("queued"), // queued | checking | in_review | approved | rejected | not_eligible | failed
    message: text("message"),
    gameId: text("game_id").references(() => game.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("game_submission_user_idx").on(t.userId, t.createdAt), index("game_submission_repo_idx").on(t.repoFullName), index("game_submission_game_idx").on(t.gameId)],
);

export const moderationReport = pgTable(
  "moderation_report",
  {
    id: id(),
    reporterId: text("reporter_id").references(() => user.id, { onDelete: "set null" }),
    targetType: reportTarget("target_type").notNull(),
    targetId: text("target_id").notNull(),
    reason: text("reason").notNull(),
    details: text("details").notNull().default(""),
    status: reportStatus("status").notNull().default("open"),
    resolvedById: text("resolved_by_id").references(() => user.id, { onDelete: "set null" }),
    resolution: text("resolution"),
    createdAt: createdAt(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  },
  (t) => [index("report_status_idx").on(t.status, t.createdAt), uniqueIndex("report_unique_open").on(t.reporterId, t.targetType, t.targetId)],
);

/* ───────────────────────────── social ───────────────────────────── */

export const friendRequest = pgTable(
  "friend_request",
  {
    id: id(),
    fromUserId: text("from_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    toUserId: text("to_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    status: friendRequestStatus("status").notNull().default("pending"),
    createdAt: createdAt(),
    respondedAt: timestamp("responded_at", { withTimezone: true }),
  },
  (t) => [index("friend_request_to_idx").on(t.toUserId, t.status), index("friend_request_from_idx").on(t.fromUserId, t.status)],
);

export const friendship = pgTable(
  "friendship",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    friendId: text("friend_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.friendId] }), index("friendship_friend_idx").on(t.friendId)],
);

export const directMessage = pgTable(
  "direct_message",
  {
    id: id(),
    senderId: text("sender_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    recipientId: text("recipient_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("dm_pair_idx").on(t.senderId, t.recipientId, t.createdAt), index("dm_recipient_unread_idx").on(t.recipientId, t.readAt)],
);

export const notification = pgTable(
  "notification",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    type: text("type").notNull(), // friend_request | friend_accepted | message | reply | review_vote | game_playable | game_update | report_resolved | submission
    title: text("title").notNull(),
    body: text("body").notNull().default(""),
    link: text("link"),
    data: jsonb("data").$type<Record<string, unknown>>().notNull().default({}),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("notification_user_idx").on(t.userId, t.createdAt), index("notification_unread_idx").on(t.userId, t.readAt)],
);

/* ───────────────────────────── settings ───────────────────────────── */

export type NotificationPrefs = { friendRequests: boolean; messages: boolean; replies: boolean; wishlist: boolean; gameUpdates: boolean; reviewVotes: boolean };
export type PlayerPrefs = { autoFullscreen: boolean; showFps: boolean; pauseOnBlur: boolean; confirmExit: boolean; touchControls: "auto" | "always" | "never" };

export const userSettings = pgTable("user_settings", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  theme: text("theme").notNull().default("dark"), // dark | midnight | high-contrast
  density: text("density").notNull().default("comfortable"), // comfortable | compact
  language: text("language").notNull().default("en"),
  masterVolume: integer("master_volume").notNull().default(80),
  muteInBackground: boolean("mute_in_background").notNull().default(true),
  reducedMotion: text("reduced_motion").notNull().default("system"), // system | on | off
  fontScale: integer("font_scale").notNull().default(100),
  underlineLinks: boolean("underline_links").notNull().default(false),
  defaultLibraryView: text("default_library_view").notNull().default("grid"), // grid | list
  hoverPreviews: boolean("hover_previews").notNull().default(true),
  notificationPrefs: jsonb("notification_prefs")
    .$type<NotificationPrefs>()
    .notNull()
    .default({ friendRequests: true, messages: true, replies: true, wishlist: true, gameUpdates: true, reviewVotes: false }),
  playerPrefs: jsonb("player_prefs")
    .$type<PlayerPrefs>()
    .notNull()
    .default({ autoFullscreen: false, showFps: false, pauseOnBlur: true, confirmExit: false, touchControls: "auto" }),
  updatedAt: updatedAt(),
});

/* ───────────────────────────── jobs & platform ───────────────────────────── */

export const syncJob = pgTable(
  "sync_job",
  {
    id: id(),
    type: text("type").notNull(), // discover | refresh_repo | refresh_all | install_build | check_launch | capture_screenshots | check_updates | process_submission
    status: jobStatus("status").notNull().default("queued"),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
    result: jsonb("result").$type<Record<string, unknown> | null>(),
    log: text("log").notNull().default(""),
    error: text("error"),
    attempts: integer("attempts").notNull().default(0),
    maxAttempts: integer("max_attempts").notNull().default(3),
    progress: integer("progress").notNull().default(0),
    runAt: timestamp("run_at", { withTimezone: true }).notNull().defaultNow(),
    startedAt: timestamp("started_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    lockedBy: text("locked_by"),
    createdById: text("created_by_id").references(() => user.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("sync_job_queue_idx").on(t.status, t.runAt), index("sync_job_type_idx").on(t.type, t.createdAt)],
);

export const githubCache = pgTable("github_cache", {
  url: text("url").primaryKey(),
  etag: text("etag"),
  lastModified: text("last_modified"),
  body: jsonb("body"),
  status: integer("status").notNull(),
  fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull().defaultNow(),
});

export const appSetting = pgTable("app_setting", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  updatedAt: updatedAt(),
});

/* ───────────────────────────── relations ───────────────────────────── */

export const userRelations = relations(user, ({ many, one }) => ({
  library: many(libraryEntry),
  wishlist: many(wishlistEntry),
  reviews: many(review),
  settings: one(userSettings, { fields: [user.id], references: [userSettings.userId] }),
}));

export const gameSubmissionRelations = relations(gameSubmission, ({ one }) => ({
  user: one(user, { fields: [gameSubmission.userId], references: [user.id] }),
  game: one(game, { fields: [gameSubmission.gameId], references: [game.id] }),
}));

export const repositoryRelations = relations(repository, ({ one }) => ({
  game: one(game, { fields: [repository.id], references: [game.repositoryId] }),
}));

export const gameRelations = relations(game, ({ one, many }) => ({
  repository: one(repository, { fields: [game.repositoryId], references: [repository.id] }),
  versions: many(gameVersion),
  assets: many(gameAsset),
  genres: many(gameGenre),
  tags: many(gameTag),
  reviews: many(review),
  discussions: many(discussion),
}));

export const gameVersionRelations = relations(gameVersion, ({ one }) => ({
  game: one(game, { fields: [gameVersion.gameId], references: [game.id] }),
}));
export const gameAssetRelations = relations(gameAsset, ({ one }) => ({
  game: one(game, { fields: [gameAsset.gameId], references: [game.id] }),
}));
export const gameGenreRelations = relations(gameGenre, ({ one }) => ({
  game: one(game, { fields: [gameGenre.gameId], references: [game.id] }),
  genre: one(genre, { fields: [gameGenre.genreId], references: [genre.id] }),
}));
export const gameTagRelations = relations(gameTag, ({ one }) => ({
  game: one(game, { fields: [gameTag.gameId], references: [game.id] }),
  tag: one(tag, { fields: [gameTag.tagId], references: [tag.id] }),
}));
export const libraryEntryRelations = relations(libraryEntry, ({ one }) => ({
  user: one(user, { fields: [libraryEntry.userId], references: [user.id] }),
  game: one(game, { fields: [libraryEntry.gameId], references: [game.id] }),
}));
export const wishlistEntryRelations = relations(wishlistEntry, ({ one }) => ({
  user: one(user, { fields: [wishlistEntry.userId], references: [user.id] }),
  game: one(game, { fields: [wishlistEntry.gameId], references: [game.id] }),
}));
export const reviewRelations = relations(review, ({ one }) => ({
  game: one(game, { fields: [review.gameId], references: [game.id] }),
  user: one(user, { fields: [review.userId], references: [user.id] }),
}));
export const discussionRelations = relations(discussion, ({ one, many }) => ({
  game: one(game, { fields: [discussion.gameId], references: [game.id] }),
  author: one(user, { fields: [discussion.authorId], references: [user.id] }),
  replies: many(reply),
}));
export const replyRelations = relations(reply, ({ one }) => ({
  discussion: one(discussion, { fields: [reply.discussionId], references: [discussion.id] }),
  author: one(user, { fields: [reply.authorId], references: [user.id] }),
}));

export type Game = typeof game.$inferSelect;
export type Repository = typeof repository.$inferSelect;
export type GameVersion = typeof gameVersion.$inferSelect;
export type GameAsset = typeof gameAsset.$inferSelect;
export type User = typeof user.$inferSelect;
export type UserSettings = typeof userSettings.$inferSelect;
export type SyncJob = typeof syncJob.$inferSelect;
