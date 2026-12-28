import { CircleCheck, FileArchive, FolderOpen, GitBranch, LoaderCircle, Upload } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { facets, GAMES, PLATFORM_LABEL } from "../data";
import {
  attachReleaseRom,
  buildNewGame,
  downloadGithub,
  draftFromFiles,
  fromDrop,
  fromFileList,
  githubQuota,
  inspectGithub,
  type Draft,
  type PickedFile,
  type Rights,
} from "../importers";
import { actions } from "../store";
import { addUserGame, LARGE_GAME_BYTES, MAX_GAME_BYTES, storageMode } from "../usergames";
import { bytes, cn, Link, navigate, Notice, Page, useToast } from "../ui";

type Tab = "computer" | "github";

export function AddGamePage({ params }: { params: URLSearchParams }) {
  const tab: Tab = params.get("from") === "github" ? "github" : "computer";
  const [draft, setDraft] = useState<Draft | null>(null);
  useEffect(() => {
    document.title = "Add a game · GameDeck";
    return () => {
      document.title = "GameDeck";
    };
  }, []);
  useEffect(() => setDraft(null), [tab]);

  return (
    <Page className="max-w-[900px]">
      <h1 className="mb-1 text-[26px] font-normal text-white">Add a game</h1>
      <p className="mb-4 max-w-2xl text-[14px] text-gd-muted">
        Add HTML5 games, Unity WebGL games and NES, Game Boy or Game Boy Color homebrew to this copy of GameDeck. Added games are saved in this browser, not inside GameDeck.html, and play offline like the built-in ones.
      </p>
      {storageMode() === "memory" && (
        <div className="mb-4">
          <Notice tone="warn">This browser isn't letting GameDeck keep added games (private browsing or blocked storage). You can still add and play games, but they'll be gone when you close this tab.</Notice>
        </div>
      )}
      <div className="mb-4 flex gap-1 border-b border-white/10" role="tablist" aria-label="Where the game comes from">
        <TabButton active={tab === "computer"} onClick={() => navigate("/add", true)} icon={<FolderOpen className="h-4 w-4" />}>From your computer</TabButton>
        <TabButton active={tab === "github"} onClick={() => navigate("/add?from=github", true)} icon={<GitBranch className="h-4 w-4" />}>From a GitHub link</TabButton>
      </div>
      <div role="tabpanel">
        {draft ? <Review draft={draft} onDraft={setDraft} onCancel={() => setDraft(null)} /> : tab === "computer" ? <FromComputer onDraft={setDraft} /> : <FromGithub onDraft={setDraft} />}
      </div>
    </Page>
  );
}

function TabButton({ active, onClick, icon, children }: { active: boolean; onClick: () => void; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <button role="tab" aria-selected={active} onClick={onClick} className={cn("-mb-px flex items-center gap-2 border-b-2 px-3 py-2 text-[14px]", active ? "border-gd-link text-white" : "border-transparent text-gd-muted hover:text-white")}>
      {icon}
      {children}
    </button>
  );
}

/* ───────────── From the person's computer ───────────── */

function FromComputer({ onDraft }: { onDraft: (d: Draft) => void }) {
  const fileInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState<{ done: number; total: number; unpacking?: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const read = async (picked: PickedFile[] | Promise<PickedFile[]>) => {
    setError(null);
    setBusy({ done: 0, total: 0 });
    try {
      const list = await picked;
      onDraft(await draftFromFiles(list, (done, total) => setBusy({ done, total }), (file) => setBusy((b) => ({ done: b?.done ?? 0, total: b?.total ?? 0, unpacking: file }))));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-4">
      <div
        className={cn("flex flex-col items-center gap-3 rounded-[3px] border-2 border-dashed px-4 py-10 text-center transition-colors", over ? "border-gd-link bg-[#1f3b54]/40" : "border-white/15 bg-black/20")}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          if (!busy) read(fromDrop(e.dataTransfer));
        }}
      >
        <Upload className="h-8 w-8 text-gd-link" aria-hidden />
        <p className="text-[16px] text-white">Drop a game's folder, .zip, .html file or ROM here</p>
        <div className="flex flex-wrap justify-center gap-2">
          <button className="gd-btn gd-btn-blue" onClick={() => fileInput.current?.click()} disabled={!!busy}>
            <FileArchive className="h-4 w-4" /> Choose a file
          </button>
          <button className="gd-btn gd-btn-dark" onClick={() => folderInput.current?.click()} disabled={!!busy}>
            <FolderOpen className="h-4 w-4" /> Choose a folder
          </button>
        </div>
        <input
          ref={fileInput}
          type="file"
          className="hidden"
          accept=".zip,.html,.htm,.nes,.gb,.gbc"
          data-testid="add-file-input"
          onChange={(e) => {
            if (e.target.files?.length) read(fromFileList(e.target.files));
            e.target.value = "";
          }}
        />
        <input
          ref={folderInput}
          type="file"
          className="hidden"
          data-testid="add-folder-input"
          {...({ webkitdirectory: "", directory: "" } as Record<string, string>)}
          multiple
          onChange={(e) => {
            if (e.target.files?.length) read(fromFileList(e.target.files));
            e.target.value = "";
          }}
        />
        {busy && (
          <p className="flex items-center gap-2 text-[13px] text-gd-muted" role="status">
            <LoaderCircle className="h-4 w-4 animate-spin" />
            {busy.unpacking ? `Unpacking ${busy.unpacking.split("/").pop()}…` : `Reading files${busy.total ? ` · ${bytes(busy.done)} of ${bytes(busy.total)}` : "…"}`}
          </p>
        )}
      </div>
      {error && <Notice tone="warn">{error}</Notice>}
      <div className="grid grid-cols-1 gap-4 text-[13px] sm:grid-cols-2">
        <div className="bg-black/20 p-3">
          <h2 className="mb-2 text-[12px] uppercase tracking-wider text-gd-muted">What works</h2>
          <ul className="list-disc space-y-1 pl-4 text-gd-text">
            <li>HTML5 games that run from their files: a folder or .zip with an index.html and everything it loads</li>
            <li>A game made as a single .html file</li>
            <li>Unity WebGL exports: the folder (or .zip) Unity builds, with index.html and a Build folder. Gzip and Brotli builds are unpacked for you</li>
            <li>NES ROMs (.nes) and Game Boy or Game Boy Color ROMs (.gb, .gbc)</li>
            <li>A .zip you downloaded from an added game's page, to move it to another browser</li>
          </ul>
        </div>
        <div className="bg-black/20 p-3">
          <h2 className="mb-2 text-[12px] uppercase tracking-wider text-gd-muted">What doesn't</h2>
          <ul className="list-disc space-y-1 pl-4 text-gd-text">
            <li>Godot exports, Unity projects that haven't been exported for WebGL, and games for other consoles</li>
            <li>Source code that needs a build step: add the built folder (often dist or build)</li>
            <li>Games that need a server or load files from other websites, because games here run offline</li>
            <li>Anything over {Math.round(MAX_GAME_BYTES / 1e6)} MB</li>
          </ul>
        </div>
      </div>
      <p className="text-[12px] text-gd-dim">Only add games you made or have the right to use, such as games whose license allows copying. Games you add stay on this device; GameDeck doesn't upload them anywhere.</p>
    </div>
  );
}

/* ───────────── From a GitHub link ───────────── */

function FromGithub({ onDraft }: { onDraft: (d: Draft) => void }) {
  const [url, setUrl] = useState("");
  const [steps, setSteps] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);
  const quota = githubQuota();

  const check = async () => {
    if (!url.trim()) return;
    abort.current?.abort();
    const ctrl = new AbortController();
    abort.current = ctrl;
    setError(null);
    setSteps([]);
    setBusy(true);
    try {
      const { draft } = await inspectGithub(url, (s) => setSteps((list) => [...list, s]), ctrl.signal);
      onDraft(draft);
    } catch (e) {
      if ((e as Error).name !== "AbortError") setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <form
        className="flex flex-col gap-2 sm:flex-row"
        onSubmit={(e) => {
          e.preventDefault();
          check();
        }}
      >
        <label htmlFor="gh-url" className="sr-only">GitHub repository link</label>
        <input id="gh-url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://github.com/owner/game" className="gd-input" autoComplete="off" spellCheck={false} disabled={busy} />
        <button className="gd-btn gd-btn-blue shrink-0" disabled={busy || !url.trim()}>
          {busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <GitBranch className="h-4 w-4" />} Check repository
        </button>
        {busy && (
          <button type="button" className="gd-btn gd-btn-dark shrink-0" onClick={() => abort.current?.abort()}>Cancel</button>
        )}
      </form>
      {steps.length > 0 && (
        <ol className="space-y-1 text-[13px]" aria-live="polite">
          {steps.map((s, i) => (
            <li key={i} className="flex items-center gap-2 text-gd-text">
              {busy && i === steps.length - 1 ? <LoaderCircle className="h-4 w-4 animate-spin text-gd-link" /> : <CircleCheck className={cn("h-4 w-4", error && i === steps.length - 1 ? "text-[#f3d3a3]" : "text-gd-pos")} />}
              {s}
            </li>
          ))}
        </ol>
      )}
      {error && <Notice tone="warn">{error}</Notice>}
      <div className="bg-black/20 p-3 text-[13px] text-gd-text">
        <h2 className="mb-2 text-[12px] uppercase tracking-wider text-gd-muted">How it works</h2>
        <ol className="list-decimal space-y-1 pl-4">
          <li>GameDeck reads the repository's details from GitHub.</li>
          <li>It looks for a playable build: a web page with the game's files (often on the gh-pages branch), a Unity WebGL export, or a NES or Game Boy ROM.</li>
          <li>You check the details, then GameDeck downloads the game once. After that it plays offline.</li>
        </ol>
        <p className="mt-2 text-[12px] text-gd-dim">
          Checking a repository uses 3 to 6 of the {quota?.limit ?? 60} requests an hour GitHub allows from your network without signing in.
          {quota && ` ${quota.remaining} left until ${new Date(quota.resetAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}.`} Files are downloaded from raw.githubusercontent.com, which doesn't count toward that limit.
        </p>
      </div>
    </div>
  );
}

/* ───────────── Review and save ───────────── */

function Review({ draft, onDraft, onCancel }: { draft: Draft; onDraft: (d: Draft) => void; onCancel: () => void }) {
  const toast = useToast();
  const genreNames = useMemo(() => [...new Set([...draft.genres, ...facets().genres.map((g) => g.ref.name)])], [draft.genres]);
  const [title, setTitle] = useState(draft.title);
  const [shortDescription, setShortDescription] = useState(draft.shortDescription);
  const [developer, setDeveloper] = useState(draft.developer);
  const [genre, setGenre] = useState(draft.genres[0] ?? "");
  const [entry, setEntry] = useState(draft.entry);
  const [rights, setRights] = useState<Rights>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [unpacking, setUnpacking] = useState<string | null>(null);
  const [storing, setStoring] = useState<{ done: number; total: number } | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const romInput = useRef<HTMLInputElement>(null);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);
  useEffect(() => setEntry(draft.entry), [draft.entry]);

  const needsReleaseFile = draft.plan?.kind === "release-rom" && !draft.files.length;
  const needsDownload = draft.source === "github" && !!draft.plan && draft.plan.kind !== "release-rom" && !draft.files.length;
  const canSave = !saving && title.trim().length > 0 && !needsReleaseFile && (draft.source === "github" || rights !== null);

  const save = async () => {
    setError(null);
    setSaving(true);
    const ctrl = new AbortController();
    abort.current = ctrl;
    try {
      let d = draft;
      if (needsDownload) {
        setProgress({ done: 0, total: draft.totalBytes });
        d = await downloadGithub(draft, (done, total) => setProgress({ done, total }), ctrl.signal, (file) => setUnpacking(file));
      }
      setProgress(null);
      const saved = await addUserGame(buildNewGame(d, { title, shortDescription, developer, genre, entry: d.kind === "retro" ? d.entry : entry, rights }), (done, total) => setStoring({ done, total }));
      actions.addToLibrary(saved.slug);
      toast(`${saved.title} was added to your library`);
      navigate(`/game/${saved.slug}`);
    } catch (e) {
      if ((e as Error).name !== "AbortError") setError((e as Error).message);
      setSaving(false);
      setProgress(null);
      setStoring(null);
    }
  };

  const kindLabel = draft.kind === "retro" ? `${PLATFORM_LABEL[draft.platform]} ROM` : draft.engine === "unity" ? "Unity WebGL game" : "HTML5 game";
  const already = draft.repo.fullName ? GAMES.find((g) => g.repo.fullName.toLowerCase() === draft.repo.fullName.toLowerCase()) : undefined;
  return (
    <div className="grid grid-cols-1 gap-5 md:grid-cols-[minmax(0,1fr)_280px]">
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (canSave) save();
        }}
      >
        <div>
          <label htmlFor="add-title" className="gd-label">Title</label>
          <input id="add-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} required className="gd-input" />
        </div>
        <div>
          <label htmlFor="add-desc" className="gd-label">Short description</label>
          <textarea id="add-desc" value={shortDescription} onChange={(e) => setShortDescription(e.target.value)} maxLength={300} rows={3} className="gd-input" placeholder={draft.source === "github" ? "" : "Optional. What's the game about?"} />
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="add-dev" className="gd-label">Developer</label>
            <input id="add-dev" value={developer} onChange={(e) => setDeveloper(e.target.value)} maxLength={80} className="gd-input" placeholder="Who made it (optional)" readOnly={draft.source === "github"} />
            {draft.source === "github" && <p className="mt-1 text-[11px] text-gd-dim">The repository owner on GitHub.</p>}
          </div>
          <div>
            <label htmlFor="add-genre" className="gd-label">Genre</label>
            <input id="add-genre" value={genre} onChange={(e) => setGenre(e.target.value)} list="add-genres" maxLength={40} className="gd-input" />
            <datalist id="add-genres">
              {genreNames.map((g) => (
                <option key={g} value={g} />
              ))}
            </datalist>
          </div>
        </div>
        {draft.kind === "html5" && draft.entryOptions.length > 1 && (
          <div>
            <label htmlFor="add-entry" className="gd-label">Page that starts the game</label>
            <select id="add-entry" value={entry} onChange={(e) => setEntry(e.target.value)} className="gd-input">
              {draft.entryOptions.map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>
          </div>
        )}
        {draft.kind === "retro" && draft.entryOptions.length > 1 && draft.source === "file" && (
          <div>
            <label htmlFor="add-rom" className="gd-label">ROM to add</label>
            <select id="add-rom" value={draft.entry} onChange={(e) => onDraft({ ...draft, entry: e.target.value })} className="gd-input">
              {draft.entryOptions.map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>
          </div>
        )}

        {needsReleaseFile && draft.plan?.release && (
          <div className="space-y-2 rounded-[2px] bg-[#1f3b54]/70 p-3 text-[13px] text-gd-text">
            <p>
              This game's ROM is only published as a release file, and GitHub doesn't let web pages download release files directly. Download <strong className="text-white">{draft.plan.release.asset}</strong>
              {draft.plan.release.size ? ` (${bytes(draft.plan.release.size)})` : ""} from the release page, then choose it here.
            </p>
            <div className="flex flex-wrap gap-2">
              <a href={draft.plan.release.pageUrl} target="_blank" rel="noopener noreferrer" className="gd-btn gd-btn-soft">Open release {draft.plan.release.tag} on GitHub</a>
              <button type="button" className="gd-btn gd-btn-blue" onClick={() => romInput.current?.click()}>Choose the downloaded ROM</button>
            </div>
            <input
              ref={romInput}
              type="file"
              accept=".nes,.gb,.gbc"
              className="hidden"
              data-testid="release-rom-input"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (!f) return;
                try {
                  setError(null);
                  onDraft(await attachReleaseRom(draft, f));
                } catch (err) {
                  setError((err as Error).message);
                }
              }}
            />
          </div>
        )}

        {draft.source === "file" && (
          <fieldset className="space-y-1.5 rounded-[2px] bg-black/20 p-3">
            <legend className="gd-label mb-2 px-1">Your right to use this game</legend>
            {(
              [
                ["own", "I made this game"],
                ["license", "Its license allows copying it"],
                ["permission", "Its owner gave me permission"],
              ] as const
            ).map(([value, label]) => (
              <label key={value} className="flex items-center gap-2 text-[14px] text-gd-text">
                <input type="radio" name="rights" value={value} checked={rights === value} onChange={() => setRights(value)} className="accent-[#66c0f4]" />
                {label}
              </label>
            ))}
            <p className="pt-1 text-[11px] text-gd-dim">GameDeck keeps the game on this device only. This is noted on the game's page.</p>
          </fieldset>
        )}

        {already && (
          <Notice>
            {already.userAdded ? "You already added this repository as " : "GameDeck already includes this game: "}
            <Link to={`/game/${already.slug}`} className="gd-link">{already.title}</Link>. You can still add another copy.
          </Notice>
        )}
        {draft.totalBytes > LARGE_GAME_BYTES && (
          <Notice>This game is {bytes(draft.totalBytes)}. Big games take a while to save and to start, and need a computer with plenty of free memory and disk space.</Notice>
        )}
        {draft.warnings.map((w) => (
          <Notice key={w} tone="warn">{w}</Notice>
        ))}
        {error && <Notice tone="warn">{error}</Notice>}

        {storing && storing.total > 64 * 1024 * 1024 && (
          <div role="status" aria-live="polite">
            <p className="mb-1 text-[13px] text-gd-text">Saving in this browser · {bytes(storing.done)} of {bytes(storing.total)}</p>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
              <div className="h-full bg-gd-link transition-[width]" style={{ width: `${Math.round((storing.done / storing.total) * 100)}%` }} />
            </div>
          </div>
        )}
        {progress && (
          <div role="status" aria-live="polite">
            <p className="mb-1 text-[13px] text-gd-text">{unpacking ? `Unpacking ${unpacking.split("/").pop()}…` : `Downloading from GitHub · ${bytes(progress.done)} of ${bytes(progress.total)}`}</p>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
              <div className="h-full bg-gd-link transition-[width]" style={{ width: `${progress.total ? Math.round((progress.done / progress.total) * 100) : 5}%` }} />
            </div>
          </div>
        )}
        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <button type="button" className="gd-btn gd-btn-dark" disabled={saving && !progress} onClick={() => (saving ? abort.current?.abort() : onCancel())}>
            {saving && needsDownload ? "Cancel download" : "Start over"}
          </button>
          <button className="gd-btn gd-btn-green" disabled={!canSave}>
            {saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : null}
            {needsDownload ? `Download and add (${bytes(draft.totalBytes)})` : "Add to GameDeck"}
          </button>
        </div>
      </form>

      <aside className="space-y-3">
        <div className="bg-black/20 p-3 text-[12px]">
          <h2 className="mb-2 text-[12px] uppercase tracking-wider text-gd-muted">What will be added</h2>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
            <dt className="text-gd-dim">From</dt>
            <dd className="truncate text-gd-text">{draft.source === "github" ? <a href={draft.repo.url} target="_blank" rel="noopener noreferrer" className="gd-link">{draft.sourceLabel}</a> : draft.sourceLabel}</dd>
            <dt className="text-gd-dim">Type</dt>
            <dd className="text-gd-text">{kindLabel}</dd>
            <dt className="text-gd-dim">Size</dt>
            <dd className="text-gd-text">
              {draft.totalBytes ? bytes(draft.totalBytes) : "Not known yet"}
              {draft.kind === "html5" && ` · ${(draft.files.length || draft.plan?.files.length || 0).toLocaleString()} files`}
            </dd>
            {draft.version && (
              <>
                <dt className="text-gd-dim">Version</dt>
                <dd className="text-gd-text">{draft.version.ref && draft.version.ref !== draft.version.label ? `${draft.version.ref} · ${draft.version.label}` : draft.version.label}</dd>
              </>
            )}
            {draft.source === "file" && (
              <>
                <dt className="text-gd-dim">License</dt>
                <dd className="text-gd-text">{draft.license.name ?? draft.license.spdx ?? "Not stated"}</dd>
              </>
            )}
          </dl>
        </div>
        {draft.images.length > 0 && (
          <div className="bg-black/20 p-3">
            <h2 className="mb-2 text-[12px] uppercase tracking-wider text-gd-muted">Screenshots from the README</h2>
            <div className="grid grid-cols-3 gap-1.5">
              {draft.images.map((img) => (
                <img key={img.src.slice(-40)} src={img.src} alt={img.caption} className="aspect-video w-full bg-black object-cover" />
              ))}
            </div>
          </div>
        )}
        <p className="text-[11px] text-gd-dim">
          You can take screenshots while playing and use one as the cover. To change details later, open the game's page. <Link to="/settings" className="gd-link">Storage settings</Link>
        </p>
      </aside>
    </div>
  );
}
