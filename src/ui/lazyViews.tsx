/**
 * Loads Ledger at startup and splits other views and dialogs into lazy chunks. Transfer
 * loads compression and encryption dependencies when opened. The web demo prefetches
 * chunks when the browser is idle to reduce navigation delays.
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

/** Reserves space while a view loads to keep the footer in place. */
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

export const Almanac = deferred(() => loadAlmanac().then((m) => m.Almanac), <PageFallback />);
export const RecurringView = deferred(
  () => loadRecurring().then((m) => m.RecurringView),
  <PageFallback />,
);
export const SettingsView = deferred(
  () => loadSettings().then((m) => m.SettingsView),
  <PageFallback />,
);
/** Settings sections have variable height, so they render without reserved space. */
export const TransferSection = deferred(() => loadTransfer().then((m) => m.TransferSection), null);

/** Loads the dialog on first open and keeps it mounted for the closing animation. */
function useOpenedOnce(open: boolean): boolean {
  const [opened, setOpened] = useState(false);
  if (open && !opened) setOpened(true);
  return opened || open;
}

/* Command menu components share the same module. */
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
