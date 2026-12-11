/**
 * İlk açılış: veri klasörünü seç (ya da Belgeler/Scrye), sonra ad ve başlangıç bakiyesi.
 */
import { useState, type FormEvent } from "react";
import { FolderOpen, FolderPlus } from "lucide-react";
import { parseMoney } from "@/core";
import { normalizeAmount } from "./model";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ScryeState } from "./useScrye";
import { Mark } from "./Mark";

export function ChooseFolder({ state }: { state: ScryeState }) {
  return (
    <Frame>
      <h1 className="font-display text-5xl leading-tight">Scrye'ye hoş geldin.</h1>
      <p className="text-soluk mt-3 max-w-[52ch] text-lg">
        Paranın geleceğini gösteren defterin. Önce verilerinin duracağı klasörü seç. Her şey o
        klasörde, okunabilir dosyalar olarak kalır; hesap, şifre ya da internet yok.
      </p>
      <div className="mt-8 flex flex-wrap gap-3">
        <Button
          size="lg"
          className="h-11 px-5 text-base"
          onClick={state.useDefaultDir}
          data-testid="use-default-dir"
        >
          <FolderPlus /> Belgeler/Scrye klasörünü kullan
        </Button>
        <Button
          size="lg"
          variant="outline"
          className="h-11 px-5 text-base"
          onClick={state.pickDir}
          data-testid="pick-dir"
        >
          <FolderOpen /> Başka klasör seç
        </Button>
      </div>
      {state.defaultDirPath && (
        <p className="text-soluk mt-4 text-sm">
          Önerilen yer: <span className="text-foreground">{state.defaultDirPath}</span>. Klasör
          yoksa oluşturulur. Obsidian kasana koymaman iyi olur: kasa yapay zekâ araçlarınca
          okunabiliyor.
        </p>
      )}
    </Frame>
  );
}

export function Setup({ state }: { state: ScryeState }) {
  const [nick, setNick] = useState("");
  const [balance, setBalance] = useState("");
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    let opening: number;
    try {
      opening = balance.trim() ? parseMoney(normalizeAmount(balance)) : 0;
    } catch {
      setError("Tutarı 12500 ya da 12.500,50 gibi yaz.");
      return;
    }
    setError(null);
    await state.run(async () => {
      await state.store.initialize({ lang: "tr", nick: nick.trim() || undefined });
      await state.store.saveAccounts([
        {
          id: "ana-hesap",
          name: "Ana hesap",
          type: "bank",
          openingBalance: opening,
          openingDate: state.today,
        },
      ]);
    }, "Scrye hazır.");
  };

  return (
    <Frame>
      <h1 className="font-display text-5xl leading-tight">Seni tanıyalım.</h1>
      <p className="text-soluk mt-3 max-w-[52ch] text-lg">
        Klasör: <span className="text-foreground">{state.dir?.path}</span>
      </p>
      <form onSubmit={submit} className="mt-8 grid max-w-md gap-5">
        <div className="grid gap-2">
          <Label htmlFor="nick">Sana nasıl hitap edelim?</Label>
          <Input
            id="nick"
            value={nick}
            onChange={(e) => setNick(e.target.value)}
            placeholder="Lilith"
            autoFocus
            data-testid="setup-nick"
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="balance">Şu an elindeki toplam para</Label>
          <Input
            id="balance"
            inputMode="decimal"
            value={balance}
            onChange={(e) => setBalance(e.target.value)}
            placeholder="0,00"
            aria-invalid={error ? true : undefined}
            data-testid="setup-balance"
          />
          <p className="text-soluk text-sm">
            Banka, nakit, hepsi bir arada. Hesapları sonra ayırabilirsin.
          </p>
          {error && <p className="text-muhur-acik text-sm">{error}</p>}
        </div>
        <Button
          type="submit"
          size="lg"
          className="h-11 justify-self-start px-6 text-base"
          data-testid="setup-submit"
        >
          Başla
        </Button>
      </form>
    </Frame>
  );
}

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-screen px-10 py-10">
      <Mark />
      <div className="mt-[12vh] max-w-3xl">{children}</div>
    </main>
  );
}
