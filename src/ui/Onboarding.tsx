/**
 * İlk açılış, her adımda tek soru: veri klasörü (ya da Belgeler/Scrye), hitap, isteğe bağlı
 * başlangıç bakiyesi. Hesap, maaş, kira gibi bilgiler sorulmaz; boş Defter onlara yönlendirir.
 */
import { useState, type FormEvent, type ReactNode } from "react";
import { FolderOpen, FolderPlus } from "lucide-react";
import { parseMoney } from "@/core";
import { normalizeAmount } from "./model";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { ScryeState } from "./useScrye";
import { Mark } from "./Mark";
import { SETUP_STEPS, type SetupStep } from "./firstRun";
import { useLang, useT } from "@/i18n/react";

export function ChooseFolder({ state }: { state: ScryeState }) {
  const t = useT();
  const o = t.onboarding;
  return (
    <Frame step="folder" eyebrow={o.welcome} title={t.firstRun.folderQuestion} lead={o.intro}>
      <div className="flex flex-wrap gap-3">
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
        <p className="text-soluk mt-5 max-w-[60ch] text-sm">
          {o.suggested} <span className="text-foreground">{state.defaultDirPath}</span>
          {o.suggestedNote}
        </p>
      )}
    </Frame>
  );
}

/** Klasör seçildi, içi boş: önce hitap, sonra bakiye. Klasöre yalnız son adımda yazılır. */
export function Setup({ state }: { state: ScryeState }) {
  const t = useT();
  const o = t.onboarding;
  const f = t.firstRun;
  const lang = useLang();
  const [step, setStep] = useState<Exclude<SetupStep, "folder">>("nick");
  const [nick, setNick] = useState("");
  const [balance, setBalance] = useState("");
  const [error, setError] = useState<string | null>(null);
  const folder = (
    <p className="text-soluk mt-10 text-sm">
      {o.folder} <span className="text-foreground">{state.dir?.path}</span>
    </p>
  );

  const finish = async (e: FormEvent) => {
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

  if (step === "nick")
    return (
      <Frame step="nick" title={o.nick} lead={f.nickHelp}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setStep("balance");
          }}
          className="flex max-w-xl flex-wrap gap-3"
        >
          <Input
            id="nick"
            aria-label={o.nick}
            value={nick}
            onChange={(e) => setNick(e.target.value)}
            placeholder={f.nickPlaceholder}
            autoComplete="nickname"
            autoFocus
            className="h-11 min-w-64 flex-1 text-lg md:text-lg"
            data-testid="setup-nick"
          />
          <Button type="submit" size="lg" className="h-11 px-6 text-base" data-testid="setup-next">
            {f.next}
          </Button>
        </form>
        {folder}
      </Frame>
    );

  return (
    <Frame step="balance" title={o.balance} lead={o.balanceHelp}>
      <form onSubmit={finish} className="grid max-w-xl gap-3">
        <div className="flex flex-wrap gap-3">
          <div className="relative w-64">
            <Input
              id="balance"
              aria-label={o.balance}
              inputMode="decimal"
              value={balance}
              onChange={(e) => setBalance(e.target.value)}
              placeholder={t.common.amountPlaceholder}
              aria-invalid={error ? true : undefined}
              autoComplete="off"
              autoFocus
              className="font-display h-11 pr-9 text-right text-2xl md:text-2xl"
              data-testid="setup-balance"
            />
            <span className="text-soluk pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-lg">
              ₺
            </span>
          </div>
          <Button
            type="submit"
            size="lg"
            className="h-11 px-6 text-base"
            data-testid="setup-submit"
          >
            {o.start}
          </Button>
        </div>
        {error && <p className="text-muhur-acik text-sm">{error}</p>}
        <button
          type="button"
          onClick={() => setStep("nick")}
          className="text-soluk hover:text-foreground cursor-pointer justify-self-start text-sm focus-visible:outline-2"
          data-testid="setup-back"
        >
          ‹ {f.back}
        </button>
      </form>
      {folder}
    </Frame>
  );
}

/** Adım çerçevesi: üstte ilerleme çentikleri, büyük başlıkta tek soru, altında ne olacağı. */
function Frame({
  step,
  eyebrow,
  title,
  lead,
  children,
}: {
  step: SetupStep;
  eyebrow?: string;
  title: string;
  lead: string;
  children: ReactNode;
}) {
  const t = useT();
  const at = SETUP_STEPS.indexOf(step);
  return (
    <main className="min-h-screen px-10 py-10" data-testid={`onboarding-${step}`}>
      <Mark />
      <div className="mt-[12vh] max-w-3xl">
        <div className="mb-6 flex items-center gap-4">
          <span
            className="flex gap-1.5"
            role="img"
            aria-label={t.firstRun.step(at + 1, SETUP_STEPS.length)}
          >
            {SETUP_STEPS.map((s, i) => (
              <span
                key={s}
                className={cn("h-1 w-8 rounded-full", i <= at ? "bg-[var(--pirinc)]" : "bg-cizgi")}
              />
            ))}
          </span>
          {eyebrow && <span className="font-display text-pirinc text-xl italic">{eyebrow}</span>}
        </div>
        <h1 className="font-display text-5xl leading-tight">{title}</h1>
        <p className="text-soluk mt-3 mb-8 max-w-[52ch] text-lg">{lead}</p>
        {children}
      </div>
    </main>
  );
}
