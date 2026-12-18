/**
 * Scrye arayüzünün girişi: klasör yoksa seçim, veri yoksa ilk kurulum, sonra Almanak.
 */
import { useEffect } from "react";
import { Toaster } from "sonner";
// Sonner stilini çalışma anında <style> ile ekler; Tauri release CSP'sine nonce koyduğu için
// 'unsafe-inline' yok sayılır ve o etiket engellenir (bildirimler görünmez, 12-18). Dosya olarak
// pakete girince 'self' kaynağından yüklenir.
import "sonner/dist/styles.css";
import { Button } from "@/components/ui/button";
import { ChooseFolder, Setup } from "./ui/Onboarding";
import { Shell } from "./ui/Shell";
import { useScrye } from "./ui/useScrye";
import { DemoBanner } from "./demo/DemoBanner";
import { IS_DEMO } from "./demo/mode";
import { useT } from "./i18n/react";
import { useTheme } from "./ui/theme";
import { syncAppIcon } from "./ui/appIcon";
import { AppContextMenu } from "./ui/AppContextMenu";

export default function App() {
  const state = useScrye();
  const t = useT();
  const theme = useTheme();
  useEffect(() => {
    void syncAppIcon(theme);
  }, [theme]);
  const { dir, dirKnown, data } = state;

  let body;
  if (!dirKnown) body = null;
  else if (!dir?.path) body = <ChooseFolder state={state} />;
  else if (!data) body = <p className="text-soluk p-10">{t.app.readingFolder}</p>;
  else if (data.needsMigration)
    body = (
      <div className="p-10">
        <p className="mb-4 text-lg">{t.app.migrate}</p>
        <Button onClick={() => state.run(() => state.store.migrate(), t.app.migrated)}>
          {t.app.migrateButton}
        </Button>
      </div>
    );
  else if (!data.initialized) body = <Setup state={state} />;
  else body = <Shell state={state} data={data} />;

  return (
    <AppContextMenu>
      {IS_DEMO && <DemoBanner />}
      {body}
      {/* Bildirimler temanın açılır yüzeyinde; Gün temasında açık, diğerlerinde koyu. */}
      <Toaster
        theme={theme === "gun" ? "light" : "dark"}
        position="bottom-right"
        gap={10}
        toastOptions={{
          classNames: {
            toast:
              "!bg-popover !border-border !text-foreground !font-sans !rounded-xl !px-4 !py-3.5 !shadow-lg !gap-3",
            title: "!font-semibold !text-sm",
            description: "!text-soluk !text-[13px]",
            success: "[&_[data-icon]]:!text-yosun",
            error: "[&_[data-icon]]:!text-muhur-acik",
            warning: "[&_[data-icon]]:!text-uyari",
            info: "[&_[data-icon]]:!text-pirinc",
            actionButton:
              "!bg-pirinc !text-vurgu-yazi !rounded-full !h-7 !px-3 !text-xs !font-semibold",
            cancelButton: "!bg-yuzey-2 !text-foreground !rounded-full !h-7 !px-3 !text-xs",
          },
        }}
      />
    </AppContextMenu>
  );
}
