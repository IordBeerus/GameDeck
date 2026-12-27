import { Download, Plus, RotateCcw, Upload } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { BUILD, userGames } from "../data";
import { actions, DEFAULT_SETTINGS, exportAll, importAll, resetAll, storageAvailable, storageUsage, useStore, writeError } from "../store";
import { bytes, cn, downloadFile, formatDate, Link, Notice, Page, useConfirm, useToast } from "../ui";
import { deleteUserGames, storageMode, userGamesSize } from "../usergames";

export function SettingsPage() {
  const s = useStore((st) => st.settings);
  const [confirm, confirmNode] = useConfirm();
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [usage, setUsage] = useState(() => storageUsage());
  const err = writeError();
  return (
    <Page className="py-6">
      <h1 className="mb-5 text-[26px] font-normal text-white">Settings</h1>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card title="Appearance">
          <Field label="Theme">
            <Segmented value={s.theme} onChange={(v) => actions.setSettings({ theme: v })} options={[["default", "GameDeck"], ["midnight", "Midnight"], ["high-contrast", "High contrast"]]} />
          </Field>
          <Field label="Density">
            <Segmented value={s.density} onChange={(v) => actions.setSettings({ density: v })} options={[["comfortable", "Comfortable"], ["compact", "Compact"]]} />
          </Field>
          <Field label="Animations">
            <Segmented value={s.motion} onChange={(v) => actions.setSettings({ motion: v })} options={[["system", "Follow system"], ["reduce", "Reduce"], ["full", "Full"]]} />
          </Field>
          <Field label={`Text size: ${Math.round(s.fontScale * 100)}%`}>
            <input type="range" min={0.9} max={1.3} step={0.05} value={s.fontScale} onChange={(e) => actions.setSettings({ fontScale: Number(e.target.value) })} className="w-full accent-[#66c0f4]" aria-label="Text size" />
          </Field>
          <Toggle label="Underline links" checked={s.underline} onChange={(v) => actions.setSettings({ underline: v })} />
          <Toggle label="Show previews when hovering over games" checked={s.hoverPreviews} onChange={(v) => actions.setSettings({ hoverPreviews: v })} />
        </Card>

        <Card title="Player">
          <Field label={`Default volume: ${Math.round(s.volume * 100)}%`}>
            <input type="range" min={0} max={1} step={0.05} value={s.volume} onChange={(e) => actions.setSettings({ volume: Number(e.target.value) })} className="w-full accent-[#66c0f4]" aria-label="Default volume" />
          </Field>
          <Toggle label="Start muted" checked={s.muted} onChange={(v) => actions.setSettings({ muted: v })} />
          <Toggle label="Mute games when the tab is in the background" checked={s.muteInBackground} onChange={(v) => actions.setSettings({ muteInBackground: v })} />
          <Field label="On-screen controller for NES and Game Boy games">
            <Segmented value={s.touchControls} onChange={(v) => actions.setSettings({ touchControls: v })} options={[["auto", "On touch screens"], ["on", "Always"], ["off", "Never"]]} />
          </Field>
          <button className="gd-btn gd-btn-dark mt-1" onClick={() => { actions.setSettings({ ...DEFAULT_SETTINGS }); toast("Settings reset to defaults"); }}>
            <RotateCcw className="h-4 w-4" /> Reset settings
          </button>
        </Card>

        <Card title="Your data">
          {!storageAvailable && <Notice tone="warn">This browser isn't saving GameDeck data. Export it before you close the tab.</Notice>}
          {err && <Notice tone="warn">{err} Export your data, then delete saved data for games you no longer play.</Notice>}
          <p className="text-[13px] text-gd-text">
            Your library, play time, wishlist, reviews, profile, settings and game saves are stored in this browser for this file only. Nothing is sent anywhere.
          </p>
          <p className="text-[12px] text-gd-muted">Using {bytes(usage)} of this browser's storage.</p>
          <p className="text-[12px] text-gd-muted">To move to another browser or computer, export your data there and import it in the other copy of GameDeck.html. The export doesn't include games you added; download each one as a .zip from its page and add it again there.</p>
          <div className="flex flex-wrap gap-2 pt-1">
            <button className="gd-btn gd-btn-blue" onClick={() => { downloadFile(`gamedeck-data-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(exportAll(), null, 2)); toast("Export downloaded"); }}>
              <Download className="h-4 w-4" /> Export data
            </button>
            <button className="gd-btn gd-btn-dark" onClick={() => fileRef.current?.click()}>
              <Upload className="h-4 w-4" /> Import data
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (!file) return;
                try {
                  const data = JSON.parse(await file.text());
                  if (!(await confirm("Import this data?", "Your current library, play time, wishlist, reviews, profile and settings will be replaced by the ones in the file. Game saves in the file are added.", "Import"))) return;
                  importAll(data);
                  setUsage(storageUsage());
                  toast("Data imported");
                } catch (error) {
                  toast((error as Error).message || "That file couldn't be read.", "error");
                }
              }}
            />
            <button
              className="gd-btn gd-btn-danger"
              onClick={async () => {
                if (await confirm("Delete all GameDeck data?", "Your library, play time, wishlist, reviews, profile, settings and every game's saved progress in this browser will be deleted. This can't be undone. Export first if you want to keep a copy. Games you added are kept; remove them under Games you added.", "Delete everything", true)) {
                  resetAll();
                  setUsage(storageUsage());
                  toast("All GameDeck data deleted");
                }
              }}
            >
              Delete all data
            </button>
          </div>
        </Card>

        <AddedGamesCard />

        <Card title="This file">
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[13px]">
            <dt className="text-gd-muted">Edition</dt>
            <dd className="text-white">GameDeck offline edition</dd>
            <dt className="text-gd-muted">Built</dt>
            <dd className="text-white">{formatDate(BUILD.builtAt)}</dd>
            <dt className="text-gd-muted">Games</dt>
            <dd className="text-white">{BUILD.games}</dd>
          </dl>
          <p className="text-[12px] text-gd-muted">This file doesn't update itself. A newer catalog comes with a newer copy of GameDeck.html, built by the GameDeck server (<code className="text-gd-text">npm run single-file</code>).</p>
        </Card>
      </div>
      {confirmNode}
    </Page>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3 bg-black/25 p-4">
      <h2 className="gd-section-title">{title}</h2>
      {children}
    </section>
  );
}
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="gd-label">{label}</p>
      {children}
    </div>
  );
}
function Segmented<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: [T, string][] }) {
  return (
    <div className="flex flex-wrap gap-1" role="radiogroup">
      {options.map(([v, label]) => (
        <button key={v} role="radio" aria-checked={value === v} onClick={() => onChange(v)} className={cn("rounded-[2px] px-3 py-1.5 text-[13px]", value === v ? "bg-gd-tagbg text-white ring-1 ring-gd-link/40" : "bg-black/30 text-gd-text hover:text-white")}>
          {label}
        </button>
      ))}
    </div>
  );
}
function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 py-1 text-[13px] text-gd-text">
      {label}
      <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)} className={cn("relative h-[22px] w-[40px] shrink-0 rounded-full transition-colors", checked ? "bg-[#1a9fff]" : "bg-[#3d4450]")}>
        <span className={cn("absolute top-[3px] h-4 w-4 rounded-full bg-white transition-[left]", checked ? "left-[21px]" : "left-[3px]")} />
        <span className="sr-only">{label}</span>
      </button>
    </label>
  );
}

function AddedGamesCard() {
  const [confirm, confirmNode] = useConfirm();
  const toast = useToast();
  const [size, setSize] = useState<{ count: number; bytes: number } | null>(null);
  const [estimate, setEstimate] = useState<{ usage?: number; quota?: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const refresh = () => {
    userGamesSize().then(setSize, () => setSize(null));
    navigator.storage?.estimate?.().then(setEstimate, () => setEstimate(null));
  };
  useEffect(refresh, []);
  const mine = userGames();
  return (
    <Card title="Games you added">
      {storageMode() === "memory" && <Notice tone="warn">This browser isn't letting GameDeck keep added games. They'll be gone when you close this tab.</Notice>}
      <p className="text-[13px] text-gd-text">
        {mine.length === 0 ? "You haven't added any games." : `${mine.length} game${mine.length === 1 ? "" : "s"}${size ? `, using ${bytes(size.bytes)}` : ""}.`}
        {estimate?.quota ? ` This browser lets GameDeck use up to about ${bytes(estimate.quota)}.` : ""}
      </p>
      <p className="text-[12px] text-gd-muted">Added games are saved in this browser (IndexedDB), not inside GameDeck.html. Clearing this site's data in the browser removes them.</p>
      <div className="flex flex-wrap gap-2 pt-1">
        <Link to="/add" className="gd-btn gd-btn-blue"><Plus className="h-4 w-4" /> Add a game</Link>
        {mine.length > 0 && <Link to="/browse?f=added" className="gd-btn gd-btn-dark">See your games</Link>}
        {mine.length > 0 && (
          <button
            className="gd-btn gd-btn-danger"
            disabled={busy}
            onClick={async () => {
              if (!(await confirm("Remove all games you added?", `This deletes ${mine.length} game${mine.length === 1 ? "" : "s"} from this browser, with their play time, reviews and saved progress. Built-in games aren't affected. This can't be undone.`, "Remove all", true))) return;
              setBusy(true);
              try {
                const list = userGames();
                await deleteUserGames(list.map((g) => g.userAdded!.id));
                list.forEach((g) => actions.forgetGame(g.slug));
                toast("Games you added were removed");
              } catch (e) {
                toast((e as Error).message, "error");
              } finally {
                setBusy(false);
                refresh();
              }
            }}
          >
            Remove all added games
          </button>
        )}
      </div>
      {confirmNode}
    </Card>
  );
}
