/**
 * Alan değerlerini doğrulayarak kanonik tiplere çevirir. Her hata alanın satırıyla yazılır;
 * geçersiz değer `undefined` döner ve çağıran kaydı kullanmamaya karar verir.
 */
import { isValidIsoDate, MoneyError, parseMoneyLenient, type IsoDate, type Kurus } from "../core";
import {
  FALSE_WORDS,
  lookupValue,
  normalizeWord,
  TRUE_WORDS,
  choices,
  type Lang,
  type ValueSet,
} from "./vocabulary";
import type { MapFields } from "./yamlfields";

export function readMoney<K extends string>(
  f: MapFields<K>,
  field: K,
  opts: { positive?: boolean } = {},
): Kurus | undefined {
  const text = f.text(field);
  if (text === undefined) return undefined;
  return moneyFromText(text, f.key(field), opts, (msg) => f.issues.error(msg, f.line(field)));
}

/** Dosyadan okunan tutar: kanonik "12500.00" ya da Türkçe "12.500,00" (bkz. parseMoneyLenient). */
export function moneyFromText(
  text: string,
  label: string,
  opts: { positive?: boolean },
  fail: (message: string) => void,
): Kurus | undefined {
  try {
    const value = parseMoneyLenient(text);
    if (opts.positive && value <= 0) {
      fail(`"${label}" sıfırdan büyük olmalı: ${text}`);
      return undefined;
    }
    return value;
  } catch (err) {
    if (err instanceof MoneyError) {
      fail(`"${label}" geçersiz tutar: "${text}" (örnek: 12500.00 ya da 12.500,00)`);
      return undefined;
    }
    throw err;
  }
}

export function readDate<K extends string>(f: MapFields<K>, field: K): IsoDate | undefined {
  const text = f.text(field);
  if (text === undefined) return undefined;
  if (!isValidIsoDate(text)) {
    f.issues.error(
      `"${f.key(field)}" geçersiz tarih: "${text}" (biçim YYYY-AA-GG, ör. 2026-01-05)`,
      f.line(field),
    );
    return undefined;
  }
  return text;
}

export function readInt<K extends string>(
  f: MapFields<K>,
  field: K,
  min: number,
  max: number,
): number | undefined {
  const text = f.text(field);
  if (text === undefined) return undefined;
  return intFromText(text, min, max, (msg) =>
    f.issues.error(`"${f.key(field)}" ${msg}`, f.line(field)),
  );
}

export function intFromText(
  text: string,
  min: number,
  max: number,
  fail: (message: string) => void,
): number | undefined {
  if (!/^\d{1,9}$/.test(text)) {
    fail(`tam sayı olmalı: "${text}"`);
    return undefined;
  }
  const value = Number(text);
  if (value < min || value > max) {
    fail(`${min} ile ${max} arasında olmalı: ${text}`);
    return undefined;
  }
  return value;
}

export function readEnum<K extends string, V extends string>(
  f: MapFields<K>,
  field: K,
  set: ValueSet<V>,
  lang: Lang,
): V | undefined {
  const text = f.text(field);
  if (text === undefined) return undefined;
  const value = lookupValue(set, text);
  if (value === null) {
    f.issues.error(
      `"${f.key(field)}" için "${text}" tanınmadı; seçenekler: ${choices(set, lang)}`,
      f.line(field),
    );
    return undefined;
  }
  return value;
}

export function readBool<K extends string>(f: MapFields<K>, field: K): boolean | undefined {
  const text = f.text(field);
  if (text === undefined) return undefined;
  const word = normalizeWord(text);
  if (TRUE_WORDS.includes(word)) return true;
  if (FALSE_WORDS.includes(word)) return false;
  f.issues.error(`"${f.key(field)}" evet ya da hayır olmalı: "${text}"`, f.line(field));
  return undefined;
}

export function readString<K extends string>(f: MapFields<K>, field: K): string | undefined {
  const text = f.text(field);
  return text === "" ? undefined : text;
}

/** Zorunlu alan eksikse hata yazar. */
export function requireField<K extends string>(f: MapFields<K>, field: K, lang: Lang): boolean {
  if (f.has(field)) return true;
  f.issues.error(`"${f.fields[field][lang]}" alanı eksik`, f.line(field));
  return false;
}
