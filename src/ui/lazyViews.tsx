/**
 * Kod bölme: açılış ekranı Defter olduğu için diğer sayfalar ve komut menüsü ayrı parçalarda
 * durur ve ilk kez gösterildiklerinde yüklenir. Shell bunları asıllarıyla aynı adlarla alır;
 * sayfa çiziminde değişiklik gerekmez.
 *
 * - Takvim (Almanak), Düzenli, İşlemler, Ayarlar: ilk tıklamada yüklenir.
 * - Transfer (yedek, içe/dışa aktarma): fflate ve şifreleme yalnız burada gerekir.
 * - Komut menüsü (cmdk + bağımlılıkları) ve kalem penceresi: ilk açılışta yüklenir.
 *
 * Masaüstünde parçalar yerel diskten gelir, bekleme fark edilmez; web demosunda ağ gecikmesi
 * olmasın diye tarayıcı boşta kalınca hepsi önceden çekilir.
 */
import {
  lazy,
  Suspense,
  useState,
  type ComponentProps,
  type ComponentType,
  type JSX,
  type ReactNode,
} from "react";
import type * as Cmd from "@/components/ui/command";
import type * as Item from "./ItemDialog";
import { IS_DEMO } from "../demo/mode";

const loadViews = () => import("./Views");
const loadAlmanac = () => import("./Almanac");
const loadRecurring = () => import("./Recurring");
const loadSettings = () => import("./Settings");
const loadTransfer = () => import("./Transfer");
const loadCommand = () => import("@/components/ui/command");
const loadItemDialog = () => import("./ItemDialog");

/** Sayfa yüklenirken yerini tutan boş alan: metin yok, yanıp sönme yok, alt bilgi zıplamaz. */
function PageFallback() {
  return <div aria-busy="true" className="min-h-[60vh]" />;
}

function deferred<P extends object>(
  load: () => Promise<ComponentType<P>>,
  fallback: ReactNode,
): ComponentType<P> {
  const Lazy = lazy(async () => ({ default: await load() }));
  function Deferred(props: P) {
    return (
      <Suspense fallback={fallback}>
        <Lazy {...(props as P & JSX.IntrinsicAttributes)} />
      </Suspense>
    );
  }
  return Deferred;
}

export const TransactionsView = deferred(
  () => loadViews().then((m) => m.TransactionsView),
  <PageFallback />,
);
export const Almanac = deferred(() => loadAlmanac().then((m) => m.Almanac), <PageFallback />);
export const RecurringView = deferred(
  () => loadRecurring().then((m) => m.RecurringView),
  <PageFallback />,
);
export const SettingsView = deferred(
  () => loadSettings().then((m) => m.SettingsView),
  <PageFallback />,
);
/** Ayarlar sayfasının bir bölümü; yüksekliği belirsiz olduğu için boş yer tutmaz. */
export const TransferSection = deferred(() => loadTransfer().then((m) => m.TransferSection), null);

/**
 * Pencere bir kez açılana dek hiçbir şey çizilmez (modül de yüklenmez); açıldıktan sonra
 * kapanış animasyonu için çizili kalır.
 */
function useOpenedOnce(open: boolean): boolean {
  const [opened, setOpened] = useState(false);
  if (open && !opened) setOpened(true);
  return opened || open;
}

/* Komut menüsü: parçaların hepsi aynı modülden gelir. */
const cmd = <K extends keyof typeof Cmd>(name: K) =>
  deferred(
    () => loadCommand().then((m) => m[name] as ComponentType<ComponentProps<(typeof Cmd)[K]>>),
    null,
  );

const LazyCommandDialog = cmd("CommandDialog");
export const Command = cmd("Command");
export const CommandEmpty = cmd("CommandEmpty");
export const CommandGroup = cmd("CommandGroup");
export const CommandInput = cmd("CommandInput");
export const CommandItem = cmd("CommandItem");
export const CommandList = cmd("CommandList");
export const CommandShortcut = cmd("CommandShortcut");

export function CommandDialog(props: ComponentProps<typeof Cmd.CommandDialog>) {
  return useOpenedOnce(Boolean(props.open)) ? <LazyCommandDialog {...props} /> : null;
}

const LazyItemDialog = deferred(() => loadItemDialog().then((m) => m.ItemDialog), null);

export function ItemDialog(props: ComponentProps<typeof Item.ItemDialog>) {
  return useOpenedOnce(props.draft !== null) ? <LazyItemDialog {...props} /> : null;
}

if (IS_DEMO && typeof window !== "undefined") {
  const prefetch = () => {
    for (const load of [
      loadAlmanac,
      loadRecurring,
      loadSettings,
      loadViews,
      loadTransfer,
      loadCommand,
      loadItemDialog,
    ]) {
      void load().catch(() => {});
    }
  };
  if (typeof window.requestIdleCallback === "function")
    window.requestIdleCallback(prefetch, { timeout: 4000 });
  else setTimeout(prefetch, 1500);
}
