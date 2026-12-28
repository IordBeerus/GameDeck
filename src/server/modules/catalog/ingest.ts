import { and, desc, eq, inArray, ne } from "drizzle-orm";
import { db, schema } from "@/server/db";
import type { Classification, Controls, LaunchConfig } from "@/server/db/schema";
import { classifyRepository } from "@/server/modules/github/classify";
import { evaluateLicense, licenseName } from "@/server/modules/github/license";
import { parseReadme } from "@/server/modules/github/readme";
import type { RepoSnapshot } from "@/server/modules/github/snapshot";
import { enqueueJob } from "@/server/jobs/queue";
import {
  browserCompatFor,
  cleanDescription,
  deriveTags,
  EMULATOR_CONTROLS,
  guessGenres,
  pickTitle,
  slugify,
} from "@/server/modules/metadata/build";
import { notify } from "@/server/modules/notifications";
import { invalidateCatalog } from "./cache";
import { env } from "@/server/env";

export type Curation = {
  repo: string;
  kind: "html5" | "retro";
  adapter: string;
  platform?: "nes" | "gb" | "gbc";
  build:
    | { ref: string; path: string; entry: string; basePath?: string; sourceUrl?: string }
    | { romSource: "release"; asset: string; tag: string }
    | { romSource: "repo"; ref: string; path: string }
    | null;
  genres: string[];
  tags: string[];
  featured?: number;
  licenseNote?: string;
  controls?: { action: string; keys: string }[];
  /** The game's proper name, when the repository name or README heading doesn't give it (e.g. "DABG"). */
  title?: string;
  /** Shown on the store page when an administrator decided the game can't be played in the browser. */
  unsupportedReason?: string;
  /** Cover art URL recorded as a store asset (kind "cover"). */
  coverUrl?: string;
  /** Developer or publisher name shown on the store page when the repository owner is not the right credit. */
  developer?: string;
};

export function curationToLaunch(c: Curation, snapshot: RepoSnapshot): LaunchConfig | null {
  if (!c.build) return null;
  if ("entry" in c.build)
    return {
      type: "html5",
      ref: c.build.ref,
      path: c.build.path,
      entry: c.build.entry,
      ...(c.build.basePath ? { basePath: c.build.basePath } : {}),
      ...(c.build.sourceUrl ? { sourceUrl: c.build.sourceUrl } : {}),
    };
  const system = c.platform ?? "nes";
  if (c.build.romSource === "release") {
    const b = c.build;
    const rel = snapshot.releases.find((r) => r.tag === b.tag);
    const asset = rel?.assets.find((a) => a.name === b.asset);
    return { type: "rom", system, source: "release", tag: b.tag, asset: b.asset, url: asset?.url };
  }
  return { type: "rom", system, source: "repo", ref: c.build.ref, path: c.build.path };
}

/** Identity of the newest build source; when it changes GameDeck installs a new version. */
export function buildIdentity(launch: LaunchConfig | null, snapshot: RepoSnapshot): string | null {
  if (!launch) return null;
  if (launch.type === "rom" && launch.source === "release") return `release:${launch.tag}:${launch.asset}`;
  const ref = launch.ref;
  const head = snapshot.heads[ref];
  return head ? `${ref}@${head.sha}` : `${ref}@unknown`;
}

function versionFor(launch: LaunchConfig, snapshot: RepoSnapshot) {
  if (launch.type === "rom" && launch.source === "release") {
    const rel = snapshot.releases.find((r) => r.tag === launch.tag);
    return {
      version: launch.tag,
      source: "release",
      ref: launch.tag,
      commitSha: null,
      name: rel?.name ?? launch.tag,
      notes: rel?.body ?? "",
      url: rel?.url ?? `${snapshot.htmlUrl}/releases/tag/${launch.tag}`,
      publishedAt: rel?.publishedAt ? new Date(rel.publishedAt) : null,
    };
  }
  const ref = launch.ref;
  const head = snapshot.heads[ref];
  const sha = head?.sha ?? null;
  return {
    version: sha ? `${ref}@${sha.slice(0, 7)}` : `${ref}@latest`,
    source: "commit",
    ref,
    commitSha: sha,
    name: `Build from ${ref}`,
    notes: "",
    url: sha ? `${snapshot.htmlUrl}/tree/${sha}` : `${snapshot.htmlUrl}/tree/${ref}`,
    publishedAt: head?.date ? new Date(head.date) : null,
  };
}

async function upsertNamed(table: typeof schema.tag | typeof schema.genre, names: string[]) {
  const unique = [...new Set(names.map((n) => n.trim()).filter(Boolean))];
  if (!unique.length) return [] as { id: string; slug: string; name: string }[];
  const rows = unique.map((name) => ({ name, slug: slugify(name) }));
  await db.insert(table).values(rows).onConflictDoNothing({ target: table.slug });
  return db.select().from(table).where(inArray(table.slug, rows.map((r) => r.slug)));
}

async function uniqueSlug(base: string, gameId?: string) {
  let slug = slugify(base);
  for (let i = 2; i < 50; i++) {
    const hit = await db.query.game.findFirst({ where: and(eq(schema.game.slug, slug), gameId ? ne(schema.game.id, gameId) : undefined) });
    if (!hit) return slug;
    slug = `${slugify(base)}-${i}`;
  }
  return `${slugify(base)}-${Date.now().toString(36)}`;
}

export type IngestResult = {
  repositoryId: string;
  gameId: string;
  slug: string;
  status: string;
  created: boolean;
  newBuild: boolean;
  classification: Classification;
};

/**
 * License check for ingest. A curated entry is an administrator's decision, so its detected
 * license counts as confirmed. On later syncs an earlier administrator confirmation is kept
 * as long as the license text is unchanged; if the text changes, the automatic check applies
 * again (and an approved game goes back to review if it no longer passes).
 */
async function evaluateForIngest(snapshot: RepoSnapshot, curated: boolean) {
  const auto = evaluateLicense({ githubSpdx: snapshot.licenseSpdx, licenseText: snapshot.licenseText });
  if (curated) return auto.spdx ? evaluateLicense({ githubSpdx: snapshot.licenseSpdx, licenseText: snapshot.licenseText, adminSpdx: auto.spdx }) : auto;
  const prev = await db.query.repository.findFirst({
    where: eq(schema.repository.fullName, snapshot.fullName),
    columns: { licenseCheck: true, licenseText: true },
  });
  const confirmed = prev?.licenseCheck?.source === "admin" ? prev.licenseCheck.spdx : null;
  if (confirmed && (prev?.licenseText ?? null) === (snapshot.licenseText ?? null)) {
    return evaluateLicense({ githubSpdx: snapshot.licenseSpdx, licenseText: snapshot.licenseText, adminSpdx: confirmed });
  }
  return auto;
}

export async function ingestSnapshot(
  snapshot: RepoSnapshot,
  opts: { curation?: Curation; reviewerId?: string | null; enqueueInstall?: boolean } = {},
): Promise<IngestResult> {
  const { curation } = opts;
  const readme = snapshot.readme
    ? parseReadme(snapshot.readme.text, { owner: snapshot.owner, repo: snapshot.name, branch: snapshot.defaultBranch, readmePath: snapshot.readme.path }, { rawBase: env.githubRawUrl })
    : null;

  let classification = classifyRepository({
    name: snapshot.name,
    description: snapshot.description,
    topics: snapshot.topics,
    language: snapshot.language,
    homepage: snapshot.homepage,
    hasPages: snapshot.hasPages,
    defaultBranch: snapshot.defaultBranch,
    trees: snapshot.trees,
    releases: snapshot.releases,
    readme: snapshot.readme?.text ?? null,
  });

  let launch: LaunchConfig | null = classification.build;
  if (curation) {
    launch = curationToLaunch(curation, snapshot);
    classification = {
      ...classification,
      kind: curation.kind,
      platform: curation.kind === "html5" ? "web" : (curation.platform ?? classification.platform),
      adapter: launch ? curation.adapter : "none",
      build: launch,
      unsupportedReason: launch ? null : (curation.unsupportedReason ?? classification.unsupportedReason ?? "No compatible browser build is published."),
      signals: [...classification.signals, "curated by administrator"],
    };
  }

  const license = await evaluateForIngest(snapshot, Boolean(curation));

  /* repository */
  const repoValues = {
    githubId: snapshot.githubId,
    fullName: snapshot.fullName,
    owner: snapshot.owner,
    ownerType: snapshot.ownerType,
    name: snapshot.name,
    description: snapshot.description,
    htmlUrl: snapshot.htmlUrl,
    homepage: snapshot.homepage,
    language: snapshot.language,
    topics: snapshot.topics,
    licenseSpdx: license.spdx,
    licenseName: licenseName(license.spdx) ?? snapshot.licenseName,
    licenseCheck: license,
    licenseText: snapshot.licenseText,
    stars: snapshot.stars,
    forks: snapshot.forks,
    watchers: snapshot.watchers,
    openIssues: snapshot.openIssues,
    defaultBranch: snapshot.defaultBranch,
    hasPages: snapshot.hasPages,
    archived: snapshot.archived,
    ghCreatedAt: snapshot.createdAt ? new Date(snapshot.createdAt) : null,
    pushedAt: snapshot.pushedAt ? new Date(snapshot.pushedAt) : null,
    readme: snapshot.readme?.text ?? null,
    readmePath: snapshot.readme?.path ?? null,
    contributors: snapshot.contributors,
    releases: snapshot.releases,
    classification,
    discoveredVia: snapshot.discoveredVia,
    lastSyncedAt: new Date(snapshot.capturedAt),
    syncError: null,
  };
  const [repoRow] = await db
    .insert(schema.repository)
    .values(repoValues)
    .onConflictDoUpdate({ target: schema.repository.fullName, set: repoValues })
    .returning();

  /* game */
  const existing = await db.query.game.findFirst({ where: eq(schema.game.repositoryId, repoRow.id) });
  const title = curation?.title ?? pickTitle(snapshot.name, readme?.title ?? null, snapshot.description);
  const fromRepo = cleanDescription(snapshot.description);
  // A repository description that only repeats the title says nothing; the README summary is better.
  const repeatsTitle = fromRepo.replace(/[^a-z0-9]/gi, "").toLowerCase() === title.replace(/[^a-z0-9]/gi, "").toLowerCase();
  const shortDescription = (fromRepo.length >= 12 && !repeatsTitle ? fromRepo : "") || cleanDescription(readme?.summary) || fromRepo || `An open-source ${classification.kind === "retro" ? "retro homebrew" : "HTML5"} game by ${snapshot.owner}.`;
  const controls: Controls | null = curation?.controls?.length
    ? { source: "curated", items: curation.controls }
    : launch && EMULATOR_CONTROLS[classification.adapter]
      ? EMULATOR_CONTROLS[classification.adapter]
      : readme?.controls.length
        ? { source: "readme", items: readme.controls }
        : null;
  const releaseDates = snapshot.releases.map((r) => r.publishedAt).filter(Boolean).sort() as string[];
  const identity = buildIdentity(launch, snapshot);
  const attribution = [`"${title}" by ${snapshot.owner}`, `Source: ${snapshot.htmlUrl}`, "Store text and images are taken from the repository's README and files."].join(" · ");

  let status = existing?.status ?? "discovered";
  let reviewNotes = existing?.reviewNotes ?? null;
  // Any repository with a playable build goes to review; its license is recorded but doesn't decide.
  const publishable = classification.adapter !== "none";
  if (curation) {
    status = "approved";
    reviewNotes = curation.licenseNote ?? reviewNotes;
  } else if (!existing) {
    status = publishable ? "pending_review" : "discovered";
  }

  const metadata = {
    title,
    shortDescription,
    description: readme?.html ?? `<p>${shortDescription}</p>`,
    developer: curation?.developer ?? snapshot.owner,
    developerUrl: curation?.developer ? (snapshot.homepage ?? `https://github.com/${snapshot.owner}`) : `https://github.com/${snapshot.owner}`,
    controls,
    browserCompat: browserCompatFor(classification.adapter, { text: `${snapshot.description ?? ""} ${snapshot.readme?.text.slice(0, 4000) ?? ""}`, topics: snapshot.topics }),
  };

  const common = {
    kind: (classification.kind ?? "html5") as "html5" | "retro",
    platform: classification.platform ?? "web",
    adapter: classification.adapter,
    launchConfig: launch,
    attribution,
    releaseDate: releaseDates[0] ? new Date(releaseDates[0]) : null,
    lastUpdatedAt: snapshot.pushedAt ? new Date(snapshot.pushedAt) : null,
    status,
    reviewNotes,
    licenseNote: curation?.licenseNote ?? existing?.licenseNote ?? null,
    featuredRank: curation?.featured ?? existing?.featuredRank ?? null,
    launchStatus: launch ? (existing?.launchStatus ?? "unknown") : ("unsupported" as const),
    launchError: launch ? (existing?.launchError ?? null) : classification.unsupportedReason,
  };

  let gameRow: typeof schema.game.$inferSelect;
  if (!existing) {
    const slug = await uniqueSlug(title);
    [gameRow] = await db
      .insert(schema.game)
      .values({
        ...metadata,
        ...common,
        slug,
        repositoryId: repoRow.id,
        publishedAt: status === "approved" ? new Date() : null,
        reviewedById: curation ? (opts.reviewerId ?? null) : null,
        reviewedAt: curation ? new Date() : null,
        buildIdentity: null,
      })
      .returning();
  } else {
    [gameRow] = await db
      .update(schema.game)
      .set({
        ...(existing.metadataLocked ? {} : metadata),
        ...common,
        publishedAt: status === "approved" ? (existing.publishedAt ?? new Date()) : existing.publishedAt,
      })
      .where(eq(schema.game.id, existing.id))
      .returning();
  }

  /* tags & genres (curated tags/genres are kept; derived ones refreshed) */
  if (!gameRow.metadataLocked || !existing) {
    const tagNames = deriveTags(snapshot.topics, [
      ...(curation?.tags ?? []),
      classification.kind === "retro" ? "Retro" : "HTML5",
      ...(classification.kind === "retro" ? ["Homebrew"] : []),
      ...(classification.adapter === "unity-webgl" ? ["Unity"] : []),
      "Free to Play",
      "Open Source",
    ]);
    const genreNames = curation?.genres?.length ? curation.genres : guessGenres(snapshot.topics, `${snapshot.name} ${snapshot.description ?? ""}`);
    const [tags, genres] = await Promise.all([upsertNamed(schema.tag, tagNames), upsertNamed(schema.genre, genreNames)]);
    await db.delete(schema.gameTag).where(eq(schema.gameTag.gameId, gameRow.id));
    await db.delete(schema.gameGenre).where(eq(schema.gameGenre.gameId, gameRow.id));
    if (tags.length) await db.insert(schema.gameTag).values(tags.map((t, i) => ({ gameId: gameRow.id, tagId: t.id, weight: 1 - i * 0.02 })));
    if (genres.length) await db.insert(schema.gameGenre).values(genres.map((g) => ({ gameId: gameRow.id, genreId: g.id })));

    /* README artwork (attributed) */
    await db.delete(schema.gameAsset).where(and(eq(schema.gameAsset.gameId, gameRow.id), eq(schema.gameAsset.origin, "readme")));
    const images = readme?.images ?? [];
    if (images.length) {
      const licenseLabel = license.spdx ?? "unknown";
      const rows = images.map((img, i) => {
        const isLogo = /logo|icon/i.test(`${img.alt} ${img.url}`);
        const isBanner = /banner|header|cover|hero|title/i.test(`${img.alt} ${img.url}`);
        return {
          gameId: gameRow.id,
          kind: (isLogo ? "logo" : isBanner ? "banner" : "screenshot") as "logo" | "banner" | "screenshot",
          url: img.url,
          sourceUrl: img.sourceUrl,
          attribution: `From the ${snapshot.fullName} README${img.alt ? ` (“${img.alt}”)` : ""}`,
          license: licenseLabel,
          position: i,
          origin: "readme",
        };
      });
      await db.insert(schema.gameAsset).values(rows);
    }
    if (curation?.coverUrl) {
      const existingCover = await db.query.gameAsset.findFirst({ where: and(eq(schema.gameAsset.gameId, gameRow.id), eq(schema.gameAsset.kind, "cover")) });
      if (!existingCover) {
        await db.insert(schema.gameAsset).values({
          gameId: gameRow.id,
          kind: "cover",
          url: curation.coverUrl,
          attribution: `Cover art from the ${curation.coverUrl.includes("/gn-math/covers/") ? "gn-math/covers" : snapshot.fullName} repository`,
          license: license.spdx ?? "unknown",
          position: 0,
          origin: "admin",
        });
      }
    }
    if (readme?.videoUrls.length) {
      await db.insert(schema.gameAsset).values(
        readme.videoUrls.slice(0, 1).map((url) => ({ gameId: gameRow.id, kind: "video" as const, url, attribution: `Linked from the ${snapshot.fullName} README`, origin: "readme", position: 0 })),
      );
    }
  }

  /* versions */
  let newBuild = false;
  if (launch && identity && identity !== gameRow.buildIdentity) {
    const v = versionFor(launch, snapshot);
    const [ver] = await db
      .insert(schema.gameVersion)
      .values({ gameId: gameRow.id, ...v })
      .onConflictDoUpdate({ target: [schema.gameVersion.gameId, schema.gameVersion.version], set: { name: v.name, notes: v.notes, url: v.url, publishedAt: v.publishedAt } })
      .returning();
    await db.update(schema.game).set({ buildIdentity: identity }).where(eq(schema.game.id, gameRow.id));
    newBuild = true;
    if (opts.enqueueInstall !== false && (status === "approved" || status === "pending_review")) {
      await enqueueJob("install_build", { gameId: gameRow.id, versionId: ver.id });
    }
  }

  invalidateCatalog();
  return { repositoryId: repoRow.id, gameId: gameRow.id, slug: gameRow.slug, status, created: !existing, newBuild, classification };
}

/** Called after a build was installed: point the game at it and tell interested users. */
export async function onBuildInstalled(gameId: string, versionId: string) {
  const g = await db.query.game.findFirst({ where: eq(schema.game.id, gameId) });
  if (!g) return;
  const previous = g.currentVersionId;
  await db.update(schema.game).set({ currentVersionId: versionId, launchStatus: "unknown", launchError: null }).where(eq(schema.game.id, gameId));
  invalidateCatalog();
  if (g.status !== "approved") return;
  const version = await db.query.gameVersion.findFirst({ where: eq(schema.gameVersion.id, versionId) });

  if (previous && previous !== versionId) {
    const owners = await db.select({ userId: schema.libraryEntry.userId }).from(schema.libraryEntry).where(eq(schema.libraryEntry.gameId, gameId));
    for (const o of owners) {
      await notify(o.userId, {
        type: "game_update",
        title: `${g.title} was updated`,
        body: `Version ${version?.version ?? ""} is now live in your library.`,
        link: `/game/${g.slug}`,
        data: { gameId, versionId },
      });
    }
  } else if (!previous) {
    // First playable build: notify wishlisters who were waiting.
    const waiting = await db
      .select()
      .from(schema.wishlistEntry)
      .where(and(eq(schema.wishlistEntry.gameId, gameId), eq(schema.wishlistEntry.awaitingPlayable, true)));
    for (const w of waiting) {
      await notify(w.userId, { type: "game_playable", title: `${g.title} is now playable`, body: "A game on your wishlist can now be played in your browser.", link: `/game/${g.slug}` });
    }
    if (waiting.length) await db.update(schema.wishlistEntry).set({ awaitingPlayable: false }).where(eq(schema.wishlistEntry.gameId, gameId));
  }
}

export async function latestVersions(gameId: string, limit = 20) {
  return db.select().from(schema.gameVersion).where(eq(schema.gameVersion.gameId, gameId)).orderBy(desc(schema.gameVersion.createdAt)).limit(limit);
}
