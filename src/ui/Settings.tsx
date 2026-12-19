/**
 * Ayarlar sayfası: solda yapışkan içindekiler listesi, sağda her bölüm bir kart. Hesap,
 * kategori ve genel ayar formları Views.tsx'te; bu dosya düzeni, özellik anahtarlarını ve veri
 * klasörü bilgisini çizer.
 */
import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { FolderOpen } from "lucide-react";
import type { ScryeData } from "@/storage";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { useT } from "@/i18n/react";
import { IS_DEMO } from "../demo/mode";
import { setFeature, useFeatures, type Feature } from "./features";
import { TransferSection } from "./lazyViews";
import { ThemeSection } from "./ThemePicker";
import { AiKeySection } from "./AiIcons";
import { IN_TAURI, type ScryeState } from "./useScrye";
import { AccountsSection, CategoriesSection, SettingsSection } from "./Views";

const SECTIONS = [
  "accounts",
  "categories",
  "ai",
  "general",
  "appearance",
  "features",
  "transfer",
  "folder",
] as const;
type SectionId = (typeof SECTIONS)[number];

const anchor = (id: SectionId) => `settings-${id}`;

export function SettingsView({ state, data }: { state: ScryeState; data: ScryeData }) {
  const t = useT();
  const s = t.settingsPage;
  const { store, run, today } = state;
  const features = useFeatures(data);
  const [active, goTo] = useActiveSection();
  const saveConfig = (c: ScryeData["config"], done: string) => run(() => store.saveConfig(c), done);

  return (
    <div className="px-8 pt-6 pb-24" data-testid="settings">
      <header className="mb-7">
        <h1 className="text-[30px] leading-tight font-bold tracking-tight">{s.title}</h1>
        <p className="text-soluk mt-1 text-sm">{t.ayarlar2.subtitle}</p>
      </header>
      <div className="grid grid-cols-[200px_minmax(0,820px)] gap-8 max-[900px]:grid-cols-1">
        <nav aria-label={s.contents} className="sticky top-6 self-start max-[900px]:hidden">
          <ul className="m-0 grid list-none gap-1 p-0">
            {SECTIONS.map((id) => (
              <li key={id}>
                <a
                  href={`#${anchor(id)}`}
                  onClick={(e) => goTo(e, id)}
                  aria-current={active === id ? "location" : undefined}
                  className={cn(
                    "block rounded-full px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-2",
                    active === id
                      ? "bg-pirinc/12 text-pirinc"
                      : "text-soluk hover:bg-card hover:text-foreground",
                  )}
                >
                  {s.sections[id]}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="grid gap-5">
          <Section id="accounts" hint={t.ayarlar2.hints.accounts}>
            <AccountsSection
              data={data}
              today={today}
              cards={features.cards}
              save={(list, done) => run(() => store.saveAccounts(list), done)}
            />
          </Section>
          <Section id="categories" hint={t.ayarlar2.hints.categories}>
            <CategoriesSection data={data} save={saveConfig} store={store} run={run} />
          </Section>
          <Section id="ai" hint={t.ai.hint}>
            <AiKeySection />
          </Section>
          <Section id="general" hint={t.ayarlar2.hints.general}>
            <SettingsSection data={data} save={saveConfig} />
          </Section>
          <Section id="appearance">
            <ThemeSection />
          </Section>
          <Section id="features" hint={s.featuresIntro}>
            <ul className="m-0 -my-3 list-none divide-y p-0" data-testid="features">
              <FeatureRow
                feature="cards"
                name={s.cards}
                description={s.cardsDesc}
                on={features.cards}
                note={features.locked.cards ? s.cardsLocked : undefined}
              />
              <FeatureRow
                feature="scenario"
                name={s.scenario}
                description={s.scenarioDesc}
                on={features.scenario}
              />
            </ul>
          </Section>
          <Section id="transfer">
            <TransferSection
              data={data}
              store={store}
              today={today}
              run={run}
              adoptDir={state.adoptDir}
            />
          </Section>
          <Section id="folder" hint={IN_TAURI ? s.folderIntro : undefined}>
            <div className="flex flex-wrap items-center gap-3">
              <p
                className="bg-foreground/4 m-0 flex min-h-10 min-w-0 flex-1 items-center gap-2.5 rounded-lg border px-3 py-2 text-sm break-all select-text"
                data-testid="data-dir"
              >
                <FolderOpen aria-hidden className="text-soluk size-4 shrink-0" />
                <span className={cn(!IN_TAURI && "text-soluk")}>
                  {IN_TAURI || !IS_DEMO ? state.dir?.path : s.demoFolder}
                </span>
              </p>
              {IN_TAURI && (
                <Button
                  variant="outline"
                  size="lg"
                  onClick={() => void state.pickDir()}
                  data-testid="change-dir"
                >
                  <FolderOpen /> {s.changeFolder}
                </Button>
              )}
            </div>
          </Section>
        </div>
      </div>
    </div>
  );
}

/** Ayarlar bölümü: başlık satırı (ad, kısa açıklama) ve altında içerik, tek kartta. */
function Section({ id, hint, children }: { id: SectionId; hint?: string; children: ReactNode }) {
  const t = useT();
  return (
    <section
      id={anchor(id)}
      aria-labelledby={`${anchor(id)}-title`}
      className="bg-card scroll-mt-6 rounded-xl border p-6 shadow-(--golge)"
    >
      <header className="mb-5">
        <h2 id={`${anchor(id)}-title`} className="text-[17px] leading-tight font-bold">
          {t.settingsPage.sections[id]}
        </h2>
        {hint && <p className="text-soluk mt-1 max-w-[64ch] text-sm">{hint}</p>}
      </header>
      {children}
    </section>
  );
}

function FeatureRow({
  feature,
  name,
  description,
  on,
  note,
}: {
  feature: Feature;
  name: string;
  description: string;
  on: boolean;
  /** Kilitliyse nedeni; anahtar açık ve değiştirilemez durur. */
  note?: string;
}) {
  const id = `feature-${feature}`;
  const locked = note !== undefined;
  return (
    <li>
      <label className={cn("flex items-start gap-6 py-4", !locked && "cursor-pointer")}>
        <span className="flex-1">
          <span id={`${id}-name`} className="block text-[15px] font-semibold">
            {name}
          </span>
          <span id={`${id}-desc`} className="text-soluk mt-0.5 block text-sm">
            {description}
          </span>
          {note && (
            <span className="bg-yuzey-2 text-soluk mt-2 inline-block rounded-full px-2.5 py-0.5 text-xs font-medium">
              {note}
            </span>
          )}
        </span>
        <Switch
          checked={on}
          disabled={locked}
          onCheckedChange={(next) => setFeature(feature, next)}
          aria-labelledby={`${id}-name`}
          aria-describedby={`${id}-desc`}
          className="mt-1"
          data-testid={id}
        />
      </label>
    </li>
  );
}

/**
 * İçindekiler vurgusu: görünüm alanının üst %40'ına giren ilk bölüm etkindir; sayfanın sonuna
 * gelinince son bölüm. Listeden tıklanınca o bölüm hemen etkin olur ve kaydırma bitene dek
 * gözlemci araya girmez (kısa son bölümlerde vurgu tıklanandan kaymasın diye).
 */
function useActiveSection(): [SectionId, (e: MouseEvent, id: SectionId) => void] {
  const [active, setActive] = useState<SectionId>(SECTIONS[0]);
  const held = useRef(false);

  useEffect(() => {
    const visible = new Set<string>();
    const pick = () => {
      if (held.current) return;
      const root = document.documentElement;
      const atEnd = window.innerHeight + window.scrollY >= root.scrollHeight - 4;
      const id = atEnd
        ? SECTIONS[SECTIONS.length - 1]
        : SECTIONS.find((x) => visible.has(anchor(x)));
      if (id) setActive(id);
    };
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) visible.add(e.target.id);
          else visible.delete(e.target.id);
        }
        pick();
      },
      { rootMargin: "0px 0px -60% 0px" },
    );
    for (const id of SECTIONS) {
      const el = document.getElementById(anchor(id));
      if (el) io.observe(el);
    }
    const release = () => {
      held.current = false;
    };
    window.addEventListener("scroll", pick, { passive: true });
    window.addEventListener("scrollend", release);
    window.addEventListener("wheel", release, { passive: true });
    window.addEventListener("keydown", release);
    return () => {
      io.disconnect();
      window.removeEventListener("scroll", pick);
      window.removeEventListener("scrollend", release);
      window.removeEventListener("wheel", release);
      window.removeEventListener("keydown", release);
    };
  }, []);

  const goTo = (e: MouseEvent, id: SectionId) => {
    e.preventDefault();
    const el = document.getElementById(anchor(id));
    if (!el) return;
    held.current = true;
    setActive(id);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  };

  return [active, goTo];
}
