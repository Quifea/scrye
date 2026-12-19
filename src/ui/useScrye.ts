/**
 * Manages folder selection, loading, watching, and writes in React. Browser previews
 * load example data in memory.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { today as todayOf, type IsoDate } from "@/core";
import { MemoryAdapter, ScryeStore, type ScryeData } from "@/storage";
import { dataDir, TauriAdapter, type DataDirInfo } from "@/storage/tauri-adapter";
import { demoAdapter, embeddedSample } from "@/demo/data";
import { IS_DEMO } from "@/demo/mode";
import { applyFolderLang, t, type Lang } from "@/i18n";
import { useLang } from "@/i18n/react";

export const IN_TAURI = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

/**
 * The ?bos browser preview starts first-run setup with an empty in-memory folder and
 * opens at folder selection.
 */
function emptyRequested(): boolean {
  return !IN_TAURI && new URLSearchParams(window.location.search).has("bos");
}

/**
 * Selects storage by build mode. The web demo uses browser storage without Tauri.
 * The demo branch is stripped from desktop builds.
 */
function makeStores(): Record<Lang, ScryeStore> {
  if (IN_TAURI || emptyRequested()) {
    const store = new ScryeStore(IN_TAURI ? new TauriAdapter() : new MemoryAdapter());
    return { en: store, tr: store };
  }
  // Keep separate example data per language so edits survive language switches.
  const today = fixedToday() ?? todayOf();
  const sample = (lang: Lang) =>
    new ScryeStore(IS_DEMO ? demoAdapter(today, lang) : new MemoryAdapter(embeddedSample(lang)));
  return { en: sample("en"), tr: sample("tr") };
}

/** Display name used in the browser in place of a filesystem path. */
function browserDir(): string {
  return IS_DEMO ? t().app.demoDir : t().app.browserDir;
}

/** Freezes the browser preview date for screenshots, for example with ?bugun=2026-12-11. */
function fixedToday(): IsoDate | null {
  if (IN_TAURI) return null;
  const v = new URLSearchParams(window.location.search).get("bugun");
  return v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null;
}

export type Run = (action: () => Promise<unknown>, done?: string) => Promise<boolean>;

export interface ScryeState {
  store: ScryeStore;
  dir: DataDirInfo | null;
  /** Waits for the initial Rust folder response before choosing a startup screen. */
  dirKnown: boolean;
  data: ScryeData | null;
  today: IsoDate;
  run: Run;
  pickDir: () => Promise<void>;
  useDefaultDir: () => Promise<void>;
  defaultDirPath: string | null;
  adoptDir: (info: DataDirInfo) => void;
}

export function useScrye(): ScryeState {
  const lang = useLang();
  const stores = useMemo(makeStores, []);
  const store = stores[lang];
  const [dir, setDir] = useState<DataDirInfo | null>(
    IN_TAURI || emptyRequested() ? null : { path: browserDir(), fromEnv: false },
  );
  const [dirKnown, setDirKnown] = useState(!IN_TAURI);
  const [defaultDirPath, setDefaultDirPath] = useState<string | null>(null);
  const [data, setData] = useState<ScryeData | null>(null);
  const [today, setToday] = useState<IsoDate>(() => fixedToday() ?? todayOf());

  // Advance the active day at midnight.
  useEffect(() => {
    if (fixedToday()) return;
    const id = window.setInterval(() => {
      const now = todayOf();
      setToday((prev) => (prev === now ? prev : now));
    }, 60_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!IN_TAURI) return;
    dataDir
      .get()
      .then((info) => {
        setDir(info.path ? info : null);
        setDirKnown(true);
      })
      .catch((err) => {
        setDirKnown(true);
        toast.error(String(err));
      });
    dataDir
      .defaultPath()
      .then(setDefaultDirPath)
      .catch(() => setDefaultDirPath(null));
  }, []);

  const path = dir?.path ?? null;
  useEffect(() => {
    if (!path) return;
    let stop: (() => void) | undefined;
    let cancelled = false;
    (async () => {
      const loaded = await store.load();
      if (cancelled) return;
      if (IN_TAURI && loaded.initialized) applyFolderLang(loaded.config.lang);
      setData(loaded);
      const unwatch = await store.watch((next) => {
        setData(next);
        toast(t().app.externalChange);
      });
      if (cancelled) unwatch();
      else stop = unwatch;
    })().catch((err) => toast.error(t().app.readFailed(String(err))));
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [store, path]);

  const run: Run = useCallback(
    async (action, done) => {
      try {
        await action();
        if (done) toast.success(done);
        return true;
      } catch (err) {
        toast.error(err instanceof Error ? err.message : String(err));
        return false;
      } finally {
        setData(store.current);
      }
    },
    [store],
  );

  const pickDir = useCallback(async () => {
    if (!IN_TAURI) return setDir({ path: browserDir(), fromEnv: false });
    try {
      const info = await dataDir.pick();
      if (info) setDir(info);
    } catch (err) {
      toast.error(String(err));
    }
  }, []);

  const useDefaultDir = useCallback(async () => {
    if (!IN_TAURI) return setDir({ path: browserDir(), fromEnv: false });
    try {
      setDir(await dataDir.useDefault());
    } catch (err) {
      toast.error(String(err));
    }
  }, []);

  /** Uses a folder selected by another workflow, such as restoring a backup. */
  const adoptDir = useCallback((info: DataDirInfo) => setDir(info), []);

  return {
    store,
    dir: !IN_TAURI && dir ? { ...dir, path: browserDir() } : dir,
    dirKnown,
    data,
    today,
    run,
    pickDir,
    useDefaultDir,
    defaultDirPath: IN_TAURI ? defaultDirPath : t(lang).app.defaultDir,
    adoptDir,
  };
}
