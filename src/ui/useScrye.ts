/**
 * Veri klasörünün React durumu: klasör seçimi, yükleme, dış değişikliği izleme, yazma.
 * Tarayıcıda (npm run dev, web demosu) örnek veri belleğe yüklenir.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { today as todayOf, type IsoDate } from "@/core";
import { MemoryAdapter, ScryeStore, type ScryeData, type StorageAdapter } from "@/storage";
import { dataDir, TauriAdapter, type DataDirInfo } from "@/storage/tauri-adapter";
import { demoAdapter } from "@/demo/data";
import { IS_DEMO } from "@/demo/mode";
import { t } from "@/i18n";

export const IN_TAURI = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

function sampleAdapter(): StorageAdapter {
  const raw = import.meta.glob("/examples/ornek-veri/**/*.{md,yaml,csv}", {
    query: "?raw",
    import: "default",
    eager: true,
  }) as Record<string, string>;
  const files = Object.fromEntries(
    Object.entries(raw).map(([path, text]) => [path.replace("/examples/ornek-veri/", ""), text]),
  );
  return new MemoryAdapter(files);
}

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
function makeAdapter(): StorageAdapter {
  if (IN_TAURI) return new TauriAdapter();
  if (emptyRequested()) return new MemoryAdapter({});
  return IS_DEMO ? demoAdapter(fixedToday() ?? todayOf()) : sampleAdapter();
}

/** Tarayıcıda klasör yolu yerine gösterilen ad (açılıştaki dilde). */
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
  const store = useMemo(() => new ScryeStore(makeAdapter()), []);
  const [dir, setDir] = useState<DataDirInfo | null>(
    IN_TAURI || emptyRequested() ? null : { path: browserDir(), fromEnv: false },
  );
  const [dirKnown, setDirKnown] = useState(!IN_TAURI);
  const [defaultDirPath, setDefaultDirPath] = useState<string | null>(
    IN_TAURI ? null : t().app.defaultDir,
  );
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
      setData(await store.load());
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
    dir,
    dirKnown,
    data,
    today,
    run,
    pickDir,
    useDefaultDir,
    defaultDirPath,
    adoptDir,
  };
}
