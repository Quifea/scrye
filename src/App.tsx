/**
 * Scrye arayüzünün girişi: klasör yoksa seçim, veri yoksa ilk kurulum, sonra Almanak.
 */
import { Toaster } from "sonner";
import { Button } from "@/components/ui/button";
import { ChooseFolder, Setup } from "./ui/Onboarding";
import { Shell } from "./ui/Shell";
import { useScrye } from "./ui/useScrye";
import { DemoBanner } from "./demo/DemoBanner";
import { IS_DEMO } from "./demo/mode";
import { useT } from "./i18n/react";

export default function App() {
  const state = useScrye();
  const t = useT();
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
    <>
      {IS_DEMO && <DemoBanner />}
      {body}
      <Toaster
        theme="dark"
        position="bottom-right"
        toastOptions={{
          classNames: {
            toast: "!bg-[#2a241d] !border-[var(--cizgi)] !text-[var(--kemik)] !font-sans",
            actionButton: "!bg-[var(--pirinc)] !text-[var(--murekkep)]",
          },
        }}
      />
    </>
  );
}
