/**
 * Ayarlar sayfası: solda yapışkan içindekiler listesi, sağda tek sütun bölümler. Hesap,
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
import { IN_TAURI, type ScryeState } from "./useScrye";
import { AccountsSection, CategoriesSection, SettingsSection } from "./Views";

const SECTIONS = [
  "accounts",
  "categories",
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
    <div className="px-8 pt-7 pb-24" data-testid="settings">
      <h1 className="font-display mb-10 text-[44px] leading-none font-medium">{s.title}</h1>
      <div className="grid grid-cols-[180px_minmax(0,760px)] gap-12 max-[900px]:grid-cols-1">
        <nav aria-label={s.contents} className="sticky top-8 self-start max-[900px]:hidden">
          <ul className="m-0 grid list-none gap-0.5 p-0">
            {SECTIONS.map((id) => (
              <li key={id}>
                <a
                  href={`#${anchor(id)}`}
                  onClick={(e) => goTo(e, id)}
                  aria-current={active === id ? "location" : undefined}
                  className={cn(
                    "block border-l-2 py-1.5 pl-3 text-[15px] transition-colors focus-visible:outline-2",
                    active === id
                      ? "border-pirinc text-pirinc"
                      : "text-soluk hover:text-foreground border-transparent",
                  )}
                >
                  {s.sections[id]}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div>
          <Section id="accounts">
            <AccountsSection
              data={data}
              today={today}
              cards={features.cards}
              save={(list, done) => run(() => store.saveAccounts(list), done)}
            />
          </Section>
          <Section id="categories">
            <CategoriesSection data={data} save={saveConfig} />
          </Section>
          <Section id="general">
            <SettingsSection data={data} save={saveConfig} />
          </Section>
          <Section id="appearance">
            <ThemeSection />
          </Section>
          <Section id="features">
            <p className="text-soluk mb-2 max-w-[62ch] text-sm">{s.featuresIntro}</p>
            <ul className="m-0 list-none p-0" data-testid="features">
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
          <Section id="folder">
            {IN_TAURI ? (
              <>
                <p className="text-soluk mb-2 text-sm">{s.folderIntro}</p>
                <p
                  className="text-soluk mb-4 text-[17px] break-all select-text"
                  data-testid="data-dir"
                >
                  {state.dir?.path}
                </p>
                <Button
                  variant="outline"
                  onClick={() => void state.pickDir()}
                  data-testid="change-dir"
                >
                  <FolderOpen /> {s.changeFolder}
                </Button>
              </>
            ) : (
              <p className="text-soluk" data-testid="data-dir">
                {IS_DEMO ? s.demoFolder : state.dir?.path}
              </p>
            )}
          </Section>
        </div>
      </div>
    </div>
  );
}

function Section({ id, children }: { id: SectionId; children: ReactNode }) {
  const t = useT();
  return (
    <section
      id={anchor(id)}
      aria-labelledby={`${anchor(id)}-title`}
      className="mt-12 scroll-mt-8 border-t pt-10 first:mt-0 first:border-t-0 first:pt-0"
    >
      <h2 id={`${anchor(id)}-title`} className="font-display mb-4 text-[30px] font-medium">
        {t.settingsPage.sections[id]}
      </h2>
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
    <li className="border-b last:border-b-0">
      <label className={cn("flex items-start gap-6 py-4", !locked && "cursor-pointer")}>
        <span className="flex-1">
          <span id={`${id}-name`} className="block text-[17px] font-normal">
            {name}
          </span>
          <span id={`${id}-desc`} className="text-soluk mt-0.5 block text-sm">
            {description}
          </span>
          {note && <span className="text-soluk mt-1.5 block text-xs italic">{note}</span>}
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
