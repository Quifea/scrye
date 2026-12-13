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
import { useLang, useT } from "@/i18n/react";

export function ChooseFolder({ state }: { state: ScryeState }) {
  const t = useT();
  const o = t.onboarding;
  return (
    <Frame>
      <h1 className="font-display text-5xl leading-tight">{o.welcome}</h1>
      <p className="text-soluk mt-3 max-w-[52ch] text-lg">{o.intro}</p>
      <div className="mt-8 flex flex-wrap gap-3">
        <Button
          size="lg"
          className="h-11 px-5 text-base"
          onClick={state.useDefaultDir}
          data-testid="use-default-dir"
        >
          <FolderPlus /> {o.useDefault}
        </Button>
        <Button
          size="lg"
          variant="outline"
          className="h-11 px-5 text-base"
          onClick={state.pickDir}
          data-testid="pick-dir"
        >
          <FolderOpen /> {o.pickOther}
        </Button>
      </div>
      {state.defaultDirPath && (
        <p className="text-soluk mt-4 text-sm">
          {o.suggested} <span className="text-foreground">{state.defaultDirPath}</span>
          {o.suggestedNote}
        </p>
      )}
    </Frame>
  );
}

export function Setup({ state }: { state: ScryeState }) {
  const t = useT();
  const o = t.onboarding;
  const lang = useLang();
  const [nick, setNick] = useState("");
  const [balance, setBalance] = useState("");
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    let opening: number;
    try {
      opening = balance.trim() ? parseMoney(normalizeAmount(balance, lang)) : 0;
    } catch {
      setError(o.balanceError);
      return;
    }
    setError(null);
    await state.run(async () => {
      // Yeni klasörün dosya dili arayüz dilini izler (scrye.yaml `dil`/`lang`).
      await state.store.initialize({ lang, nick: nick.trim() || undefined });
      await state.store.saveAccounts([
        {
          id: "ana-hesap",
          name: o.mainAccount,
          type: "bank",
          openingBalance: opening,
          openingDate: state.today,
        },
      ]);
    }, o.ready);
  };

  return (
    <Frame>
      <h1 className="font-display text-5xl leading-tight">{o.setupTitle}</h1>
      <p className="text-soluk mt-3 max-w-[52ch] text-lg">
        {o.folder} <span className="text-foreground">{state.dir?.path}</span>
      </p>
      <form onSubmit={submit} className="mt-8 grid max-w-md gap-5">
        <div className="grid gap-2">
          <Label htmlFor="nick">{o.nick}</Label>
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
          <Label htmlFor="balance">{o.balance}</Label>
          <Input
            id="balance"
            inputMode="decimal"
            value={balance}
            onChange={(e) => setBalance(e.target.value)}
            placeholder={t.common.amountPlaceholder}
            aria-invalid={error ? true : undefined}
            data-testid="setup-balance"
          />
          <p className="text-soluk text-sm">{o.balanceHelp}</p>
          {error && <p className="text-muhur-acik text-sm">{error}</p>}
        </div>
        <Button
          type="submit"
          size="lg"
          className="h-11 justify-self-start px-6 text-base"
          data-testid="setup-submit"
        >
          {o.start}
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
