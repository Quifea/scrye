/**
 * Veri klasörünün React durumu: klasör seçimi, yükleme, dış değişikliği izleme, yazma.
 * Tarayıcıda (npm run dev, web demosu) örnek veri belleğe yüklenir.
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
 * Tarayıcıda (geliştirme önizlemesi ve web demosu) `?bos`: boş bellek klasörü ve klasör seçim
 * adımından başlayan ilk açılış akışı. Masaüstünde yok sayılır.
 */
function emptyRequested(): boolean {
  return !IN_TAURI && new URLSearchParams(window.location.search).has("bos");
}

/**
 * Depolama seçimi. Web demosu (`--mode demo`) derleme zamanı sabitiyle ayrılır: masaüstü
 * paketinde demo dalı ölü koddur ve atılır. Demoda Tauri hiç çağrılmaz.
 */
function makeStores(): Record<Lang, ScryeStore> {
  if (IN_TAURI || emptyRequested()) {
    const store = new ScryeStore(IN_TAURI ? new TauriAdapter() : new MemoryAdapter());
    return { en: store, tr: store };
  }
  // Örneklerde her dilin kendi belleği var; dil değiştirip dönünce düzenlemeler korunur.
  const today = fixedToday() ?? todayOf();
  const sample = (lang: Lang) =>
    new ScryeStore(IS_DEMO ? demoAdapter(today, lang) : new MemoryAdapter(embeddedSample(lang)));
  return { en: sample("en"), tr: sample("tr") };
}

/** Tarayıcıda klasör yolu yerine gösterilen ad. */
function browserDir(): string {
  return IS_DEMO ? t().app.demoDir : t().app.browserDir;
}

/** Yalnız tarayıcı önizlemesinde `?bugun=2026-12-11` ile sabit gün (ekran görüntüleri için). */
function fixedToday(): IsoDate | null {
  if (IN_TAURI) return null;
  const v = new URLSearchParams(window.location.search).get("bugun");
  return v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null;
}

export type Run = (action: () => Promise<unknown>, done?: string) => Promise<boolean>;

export interface ScryeState {
  store: ScryeStore;
  dir: DataDirInfo | null;
  /** Klasör bilgisi Rust'tan geldi mi (ilk açılışta yanlış ekranı göstermemek için). */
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

  // Gece yarısı geçince "bugün" ilerlesin.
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

  /** Başka yoldan (yedeği yeni klasöre açma) seçilen klasörü kullan. */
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
