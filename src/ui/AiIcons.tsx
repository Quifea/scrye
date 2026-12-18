/**
 * Yapay zekâyla simge (Faz 13, Lilith 12-18): Ayarlar'da Gemini anahtarı bölümü ve simge
 * seçicideki "Yapay zekâyla çiz" kısmı. Anahtar işletim sisteminin kimlik deposunda durur
 * (Rust `ai.rs`); Gemini'ye yalnız kullanıcının yazdığı kısa tarif gider. Dönen SVG
 * `iconSvg.ts` ile beyaz listeden yeniden kurulur, `scrye.yaml` `ozel_simgeler:`e yazılır.
 */
import { useEffect, useState, type FormEvent } from "react";
import { Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { useT } from "@/i18n/react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  AI_AVAILABLE,
  AiError,
  aiIcon,
  aiIconNames,
  aiKeyDelete,
  aiKeySet,
  aiKeyStatus,
} from "./aiBridge";
import { customIconSvg } from "./customIcons";
import { sanitizeIconSvg } from "./iconSvg";
import { iconNodeToSvg, parseIconNames } from "./lucidePick";

type Dict = ReturnType<typeof useT>;

/**
 * Bir "Çiz"de: model önce hazır Lucide simgelerinden en çok 3 tanesini önerir (tanınırlık
 * yüksek, stil uygulamayla aynı), yanında DRAWN kez de kendisi çizer. Toplam istek 1 + DRAWN
 * (ücretsiz kotada dakikada ~15 istek; rahat).
 */
const DRAWN = 2;

/** Hazır simge adayları; Lucide verisi ilk kullanımda tek parça olarak yüklenir. */
async function lucideCandidates(prompt: string): Promise<string[]> {
  const [text, { default: icons }] = await Promise.all([
    aiIconNames(prompt),
    import("virtual:lucide-icons"),
  ]);
  return parseIconNames(text, (n) => Object.hasOwn(icons, n)).map((n) =>
    sanitizeIconSvg(iconNodeToSvg(icons[n]!)),
  );
}

function errorText(t: Dict, err: unknown): string {
  const e = t.ai.errors;
  if (err instanceof AiError) {
    return err.code === "other" && err.detail ? `${e.other} (${err.detail})` : e[err.code];
  }
  return e.empty; // temizleyici reddetti: çizilecek bir şey çıkmadı
}

/** Anahtarın durumu; pencereler arası paylaşılmaz, her açılışta sorulur (ucuz). */
function useKeyStatus(): [boolean | null, () => void] {
  const [has, setHas] = useState<boolean | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!AI_AVAILABLE) return;
    let live = true;
    aiKeyStatus()
      .then((v) => live && setHas(v))
      .catch(() => live && setHas(false));
    return () => {
      live = false;
    };
  }, [tick]);
  return [has, () => setTick((n) => n + 1)];
}

export function AiKeySection() {
  const t = useT();
  const a = t.ai;
  const [has, refresh] = useKeyStatus();
  const [key, setKey] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  if (!AI_AVAILABLE) return <p className="text-soluk text-sm">{a.desktopOnly}</p>;

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await aiKeySet(key);
      setKey("");
      setMsg({ ok: true, text: a.saved });
      refresh();
    } catch (err) {
      setMsg({ ok: false, text: errorText(t, err) });
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    try {
      await aiKeyDelete();
      setMsg({ ok: true, text: a.removed });
      refresh();
    } catch (err) {
      setMsg({ ok: false, text: errorText(t, err) });
    }
  };

  return (
    <form onSubmit={save} className="grid max-w-2xl gap-3" data-testid="ai-key">
      <p className="text-sm">
        <span className="text-soluk">{a.status}: </span>
        <span className={cn("font-semibold", has ? "text-yosun" : "text-soluk")}>
          {has === null ? "…" : has ? a.hasKey : a.noKey}
        </span>
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Input
          type="password"
          autoComplete="off"
          spellCheck={false}
          value={key}
          onChange={(e) => setKey(e.target.value)}
          placeholder={has ? a.replacePlaceholder : a.placeholder}
          aria-label={a.keyLabel}
          className="max-w-sm flex-1"
          data-testid="ai-key-input"
        />
        <Button type="submit" disabled={busy || !key.trim()}>
          {t.common.save}
        </Button>
        {has && (
          <Button type="button" variant="destructive" onClick={() => void remove()}>
            {a.remove}
          </Button>
        )}
      </div>
      {msg && (
        <p className={cn("m-0 text-sm", msg.ok ? "text-yosun" : "text-muhur-acik")} role="status">
          {msg.text}
        </p>
      )}
      <p className="text-soluk m-0 text-xs leading-relaxed">{a.privacy}</p>
    </form>
  );
}

/**
 * Simge seçicideki kısım: tarif yaz → çiz → önizle → kullan. `onUse` SVG'yi `scrye.yaml`'a
 * yazar ve verilen adı döner; seçici simgeyi "@ad" yapar.
 */
export function AiIconGroup({
  onUse,
  disabled,
}: {
  onUse: (prompt: string, svg: string) => Promise<string | null>;
  disabled?: boolean;
}) {
  const t = useT();
  const a = t.ai;
  const [has] = useKeyStatus();
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ prompt: string; svgs: string[] } | null>(null);
  const [picked, setPicked] = useState(0);
  if (!AI_AVAILABLE) return null;
  if (has === false) return <p className="text-soluk m-0 text-xs">{a.needKey}</p>;

  const draw = async () => {
    const p = prompt.trim();
    if (!p) return;
    setBusy(true);
    setError(null);
    try {
      // Paralel: hazır simgeler önce, sonra modelin çizimleri; kullanıcı seçer.
      const results = await Promise.allSettled([
        lucideCandidates(p),
        ...Array.from({ length: DRAWN }, async () => [sanitizeIconSvg(await aiIcon(p))]),
      ]);
      const svgs = [...new Set(results.flatMap((r) => (r.status === "fulfilled" ? r.value : [])))];
      if (svgs.length === 0) throw (results[0] as PromiseRejectedResult).reason;
      setPreview({ prompt: p, svgs });
      setPicked(0);
    } catch (err) {
      setPreview(null);
      setError(errorText(t, err));
    } finally {
      setBusy(false);
    }
  };
  const use = async () => {
    const svg = preview && (preview.svgs[picked] ?? preview.svgs[0]);
    if (!preview || !svg) return;
    setBusy(true);
    try {
      if (await onUse(preview.prompt, svg)) {
        setPreview(null);
        setPrompt("");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div data-testid="ai-icon">
      <div className="flex items-center gap-2">
        <Input
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            void draw();
          }}
          maxLength={200}
          placeholder={a.promptPlaceholder}
          aria-label={a.prompt}
          className="h-8 flex-1 text-sm"
          disabled={disabled || busy}
          data-testid="ai-prompt"
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void draw()}
          disabled={disabled || busy || !prompt.trim()}
          data-testid="ai-draw"
        >
          <Sparkles />
          {busy && !preview ? a.drawing : preview ? a.redraw : a.draw}
        </Button>
      </div>
      {preview && (
        <div className="mt-2 flex items-center gap-2" role="radiogroup" aria-label={a.pick}>
          {preview.svgs.map((svg, i) => (
            <button
              key={i}
              type="button"
              role="radio"
              aria-checked={picked === i}
              aria-label={a.candidate(i + 1)}
              onClick={() => setPicked(i)}
              className={cn(
                "bg-yuzey-2 text-foreground grid size-10 place-items-center rounded-lg p-2 ring-offset-1 transition [&>svg]:size-full",
                picked === i ? "ring-primary ring-2" : "opacity-70 hover:opacity-100",
              )}
              // Beyaz listeden yeniden kurulmuş SVG.
              dangerouslySetInnerHTML={{ __html: svg }}
              data-testid="ai-preview"
            />
          ))}
          <Button type="button" size="sm" onClick={() => void use()} disabled={busy}>
            {a.use}
          </Button>
        </div>
      )}
      {error && (
        <p className="text-muhur-acik mt-1 mb-0 text-xs" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

/** Daha önce çizilmiş simgelerin küçük ızgarası (yeniden kullanmak için). */
export function CustomIconGrid({
  ids,
  value,
  onPick,
  cell,
}: {
  ids: readonly string[];
  value: string | undefined;
  onPick: (icon: string) => void;
  cell: string;
}) {
  if (ids.length === 0) return null;
  return (
    <div className="mb-2 grid grid-cols-10 gap-0.5" data-testid="icon-custom-list">
      {ids.map((id) => {
        const svg = customIconSvg(`@${id}`);
        if (!svg) return null;
        return (
          <button
            key={id}
            type="button"
            aria-label={id}
            title={id}
            aria-pressed={value === `@${id}`}
            onClick={() => onPick(`@${id}`)}
            className={cell}
          >
            <span className="size-4 [&>svg]:size-full" dangerouslySetInnerHTML={{ __html: svg }} />
          </button>
        );
      })}
    </div>
  );
}
