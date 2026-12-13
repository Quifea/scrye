/**
 * Açılıp kapanan özellikler (Faz 9 sadeleştirme). Az kullanılan bölümler arayüzden gizlenir;
 * motor ve veri değişmez, yalnız görünürlük. Tercih cihazda (`localStorage`) tutulur, veri
 * klasörüne yazılmaz.
 *
 * - `cards`: kredi kartı hesabı, ekstre, kart taksitleri. Klasörde kart hesabı varsa zorunlu
 *   açıktır (yoksa verideki kart hareketleri açıklamasız kalırdı).
 * - `scenario`: Takvim'deki "Ya bunu alırsam?" denemesi. Varsayılan kapalı.
 */
import { useSyncExternalStore } from "react";
import type { AccountType, ScryeData } from "@/storage";

export type Feature = "cards" | "scenario";
export type Features = Record<Feature, boolean>;
export type FeatureState = Features & {
  /** Verideki bir durum yüzünden kapatılamayan özellikler. */
  locked: Partial<Record<Feature, true>>;
};

const KEY = "scrye.ozellikler";

type Stored = Partial<Record<Feature, boolean>>;

function readStored(): Stored {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return {};
    const out: Stored = {};
    for (const f of ["cards", "scenario"] as const) {
      const v = (parsed as Record<string, unknown>)[f];
      if (typeof v === "boolean") out[f] = v;
    }
    return out;
  } catch {
    return {};
  }
}

/** Saf: kayıtlı tercih + veri → görünür özellikler. */
export function resolveFeatures(data: Pick<ScryeData, "accounts">, stored: Stored): FeatureState {
  const hasCard = data.accounts.some((a) => a.type === "card");
  return {
    cards: hasCard || (stored.cards ?? false),
    scenario: stored.scenario ?? false,
    locked: hasCard ? { cards: true } : {},
  };
}

const listeners = new Set<() => void>();
let snapshot = typeof localStorage === "undefined" ? {} : readStored();

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

const getSnapshot = () => snapshot;

export function setFeature(f: Feature, on: boolean): void {
  snapshot = { ...snapshot, [f]: on };
  try {
    localStorage.setItem(KEY, JSON.stringify(snapshot));
  } catch {
    // Depolama kapalıysa tercih yalnız bu oturumda geçerli.
  }
  for (const fn of listeners) fn();
}

export function useFeatures(data: Pick<ScryeData, "accounts">): FeatureState {
  const stored = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  return resolveFeatures(data, stored);
}

/** Yeni hesap formunda seçilebilen türler: kredi kartı yalnız kart özelliği açıkken. */
export function accountTypeChoices(cards: boolean): AccountType[] {
  return cards ? ["cash", "bank", "card"] : ["cash", "bank"];
}
