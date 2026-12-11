/**
 * Scrye arayüzünün girişi: klasör yoksa seçim, veri yoksa ilk kurulum, sonra Almanak.
 */
import { Toaster } from "sonner";
import { Button } from "@/components/ui/button";
import { ChooseFolder, Setup } from "./ui/Onboarding";
import { Shell } from "./ui/Shell";
import { useScrye } from "./ui/useScrye";

export default function App() {
  const state = useScrye();
  const { dir, dirKnown, data } = state;

  let body;
  if (!dirKnown) body = null;
  else if (!dir?.path) body = <ChooseFolder state={state} />;
  else if (!data) body = <p className="text-soluk p-10">Klasör okunuyor…</p>;
  else if (data.needsMigration)
    body = (
      <div className="p-10">
        <p className="mb-4 text-lg">
          Bu klasör Scrye'nin eski bir sürümüyle yazılmış. Güncellemeden önce değişen dosyaların
          yedeği alınır.
        </p>
        <Button onClick={() => state.run(() => state.store.migrate(), "Klasör güncellendi.")}>
          Klasörü güncelle
        </Button>
      </div>
    );
  else if (!data.initialized) body = <Setup state={state} />;
  else body = <Shell state={state} data={data} />;

  return (
    <>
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
