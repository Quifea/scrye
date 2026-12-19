/**
 * İlk açılış, her adımda tek soru: veri klasörü (ya da Belgeler/Scrye), hitap, isteğe bağlı
 * başlangıç bakiyesi. Hesap, maaş, kira gibi bilgiler sorulmaz; boş Defter onlara yönlendirir.
 */
import { useState, type FormEvent, type ReactNode } from "react";
import { ChevronLeft, FolderOpen, FolderPlus, Languages } from "lucide-react";
import { parseMoney } from "@/core";
import { normalizeAmount } from "./model";
import { AmountInput } from "./AmountInput";
import { filterAmountInput } from "./amountFilter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { ScryeState } from "./useScrye";
import { Mark } from "./Mark";
import { initializeFolder, SETUP_STEPS, type SetupStep } from "./firstRun";
import { CurrencyPicker } from "./CurrencyPicker";
import { onboardingCurrency } from "./currency";
import { setLang } from "@/i18n";
import { useLang, useT } from "@/i18n/react";

export function ChooseFolder({ state }: { state: ScryeState }) {
  const t = useT();
  const o = t.onboarding;
  return (
    <Frame step="folder" eyebrow={o.welcome} title={t.firstRun.folderQuestion} lead={o.intro}>
      <div className="flex flex-wrap gap-3">
        <Button
          size="lg"
          className="h-12 px-6 text-[15px]"
          onClick={state.useDefaultDir}
          data-testid="use-default-dir"
        >
          <FolderPlus /> {o.useDefault}
        </Button>
        <Button
          size="lg"
          variant="outline"
          className="h-12 px-6 text-[15px]"
          onClick={state.pickDir}
          data-testid="pick-dir"
        >
          <FolderOpen /> {o.pickOther}
        </Button>
      </div>
      {state.defaultDirPath && (
        <p className="bg-foreground/3 text-soluk mt-6 rounded-lg border px-4 py-3 text-[13px] leading-relaxed">
          {o.suggested}{" "}
          <span className="text-foreground font-semibold">{state.defaultDirPath}</span>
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
  const [selection, setSelection] = useState<string>();
  const currency = selection ?? onboardingCurrency(lang);
  const [balance, setBalance] = useState("");
  const [error, setError] = useState<string | null>(null);
  const folder = (
    <p className="text-soluk mt-8 flex items-center gap-2 border-t pt-5 text-[13px]">
      <FolderOpen aria-hidden className="size-4 shrink-0" />
      {o.folder} <span className="text-foreground font-semibold break-all">{state.dir?.path}</span>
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
    await state.run(
      () => initializeFolder(state.store, lang, nick, opening, state.today, currency),
      o.ready,
    );
  };

  if (step === "nick")
    return (
      <Frame step="nick" title={o.nick} lead={f.nickHelp}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setStep("balance");
          }}
          className="flex flex-wrap gap-3"
        >
          <Input
            id="nick"
            aria-label={o.nick}
            value={nick}
            onChange={(e) => setNick(e.target.value)}
            placeholder={f.nickPlaceholder}
            autoComplete="nickname"
            autoFocus
            className="h-12 min-w-60 flex-1 rounded-xl px-4 text-lg md:text-lg"
            data-testid="setup-nick"
          />
          <Button
            type="submit"
            size="lg"
            className="h-12 px-6 text-[15px]"
            data-testid="setup-next"
          >
            {f.next}
          </Button>
        </form>
        {folder}
      </Frame>
    );

  return (
    <Frame step="balance" title={o.balance} lead={o.balanceHelp}>
      <form onSubmit={finish} className="grid gap-4">
        <CurrencyPicker id="setup-currency" value={currency} onChange={setSelection} />
        <div className="flex flex-wrap gap-3">
          <AmountInput
            wrapperClassName="min-w-60 flex-1"
            currency={currency}
            id="balance"
            aria-label={o.balance}
            value={balance}
            onChange={(e) => setBalance(filterAmountInput(e.target.value, { negative: true }))}
            placeholder={t.common.amountPlaceholder}
            aria-invalid={error ? true : undefined}
            autoComplete="off"
            autoFocus
            className="h-12 rounded-xl text-2xl font-bold tracking-tight md:text-2xl"
            data-testid="setup-balance"
          />
          <Button
            type="submit"
            size="lg"
            className="h-12 px-6 text-[15px]"
            data-testid="setup-submit"
          >
            {o.start}
          </Button>
        </div>
        {error && <p className="text-muhur-acik text-sm">{error}</p>}
        <button
          type="button"
          onClick={() => setStep("nick")}
          className="text-soluk hover:text-foreground inline-flex cursor-pointer items-center gap-1 justify-self-start rounded-full text-sm font-semibold focus-visible:outline-2"
          data-testid="setup-back"
        >
          <ChevronLeft aria-hidden className="size-4" /> {f.back}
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
  const lang = useLang();
  const at = SETUP_STEPS.indexOf(step);
  return (
    <main
      className="flex min-h-screen flex-col px-8 py-6 [background:radial-gradient(ellipse_70%_50%_at_50%_0%,color-mix(in_srgb,var(--pirinc)_9%,transparent),transparent_70%)]"
      data-testid={`onboarding-${step}`}
    >
      <header className="flex items-center justify-between gap-3">
        <Mark />
        {step !== "balance" && (
          <Button
            variant="outline"
            onClick={() => setLang(lang === "en" ? "tr" : "en")}
            data-testid="onboarding-lang"
          >
            <Languages /> {t.command.switchLang}
          </Button>
        )}
      </header>
      <div className="mx-auto my-auto w-full max-w-xl py-10">
        <div className="bg-card rounded-2xl border p-8 shadow-(--golge) max-[560px]:p-6">
          <div className="mb-7 flex items-center justify-between gap-4">
            <span
              className="flex flex-1 gap-1.5"
              role="img"
              aria-label={t.firstRun.step(at + 1, SETUP_STEPS.length)}
            >
              {SETUP_STEPS.map((s, i) => (
                <span
                  key={s}
                  className={cn(
                    "h-1.5 flex-1 rounded-full transition-colors",
                    i <= at ? "bg-pirinc" : "bg-yuzey-2",
                  )}
                />
              ))}
            </span>
            <span aria-hidden className="text-soluk text-xs font-bold tabular-nums">
              {t.ayarlar2.step(at + 1, SETUP_STEPS.length)}
            </span>
          </div>
          {eyebrow && (
            <span className="bg-pirinc/12 text-pirinc mb-4 inline-block rounded-full px-3 py-1 text-xs font-bold">
              {eyebrow}
            </span>
          )}
          <h1 className="text-[30px] leading-tight font-bold tracking-tight">{title}</h1>
          <p className="text-soluk mt-2 mb-7 text-[15px] leading-relaxed">{lead}</p>
          {children}
        </div>
      </div>
    </main>
  );
}
