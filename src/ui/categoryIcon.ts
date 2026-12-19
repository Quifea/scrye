/**
 * Choose an icon for a free-form category name. Match case-insensitive word prefixes in Turkish and
 * English, falling back to a neutral tag.
 */
import type { LucideIcon } from "lucide-react";
import {
  Baby,
  BookOpen,
  Briefcase,
  Bus,
  Car,
  CircleEllipsis,
  Clapperboard,
  Coffee,
  CreditCard,
  Dumbbell,
  Fuel,
  Gift,
  GraduationCap,
  HandCoins,
  HeartPulse,
  House,
  Landmark,
  PawPrint,
  PiggyBank,
  Plane,
  Receipt,
  Repeat,
  Shirt,
  ShoppingCart,
  Smartphone,
  Tag,
  Utensils,
  Wrench,
  Zap,
} from "lucide-react";

/** Map word prefixes to icons. The first match wins, so more specific prefixes come first. */
const RULES: readonly (readonly [readonly string[], LucideIcon])[] = [
  [["maaş", "maas", "salary", "wage", "ücret", "bonus"], Briefcase],
  [["kira", "ev ", "home", "rent", "house", "aidat"], House],
  [["elektrik", "su ", "doğalgaz", "dogalgaz", "fatura", "bill", "utilit", "internet"], Zap],
  [["market", "grocer", "bakkal", "manav", "süpermarket"], ShoppingCart],
  [["kahve", "coffee", "kafe", "cafe"], Coffee],
  [["yeme", "yemek", "restoran", "restaurant", "eating", "food", "lokanta"], Utensils],
  [["akaryakıt", "benzin", "yakıt", "fuel", "petrol"], Fuel],
  [["ulaşım", "ulasim", "transport", "taksi", "taxi", "otobüs", "metro", "akbil"], Bus],
  [["araba", "oto ", "otomobil", "car "], Car],
  [["sağlık", "saglik", "health", "eczane", "ilaç", "doktor", "hastane", "pharmacy"], HeartPulse],
  [["spor", "gym", "fitness", "sport"], Dumbbell],
  [["kart", "card"], CreditCard],
  [["kredi", "loan", "taksit", "installment"], Landmark],
  [["abonelik", "subscription", "üyelik", "netflix", "spotify", "müzik"], Repeat],
  [["eğitim", "egitim", "education", "okul", "kurs", "school"], GraduationCap],
  [["kitap", "book"], BookOpen],
  [["eğlence", "eglence", "entertainment", "sinema", "cinema", "oyun", "konser"], Clapperboard],
  [["giyim", "clothing", "kıyafet", "ayakkabı", "clothes"], Shirt],
  [["elektronik", "electronic", "telefon", "phone", "bilgisayar"], Smartphone],
  [["tatil", "seyahat", "travel", "uçak", "otel", "holiday"], Plane],
  [["hediye", "gift", "bağış", "donation"], Gift],
  [["evcil", "pet", "kedi", "köpek", "mama"], PawPrint],
  [["çocuk", "bebek", "child", "baby", "kids"], Baby],
  [["tamir", "bakım", "repair", "maintenance"], Wrench],
  [["birikim", "tasarruf", "saving", "yatırım", "invest"], PiggyBank],
  [["vergi", "tax", "harç", "ceza"], Receipt],
  [["satış", "iade", "refund", "sale", "gelir", "income", "freelance", "serbest"], HandCoins],
  [["diğer", "other", "kategorisiz", "uncategori"], CircleEllipsis],
];

/** Check whether any word in the category name starts with the prefix. */
function matches(name: string, stem: string): boolean {
  // A trailing space requires a whole-word match.
  const exact = stem.endsWith(" ");
  const s = stem.trim();
  return name.split(/[\s\-/&,.+]+/).some((word) => (exact ? word === s : word.startsWith(s)));
}

export function categoryIcon(category: string): LucideIcon {
  const name = category.toLocaleLowerCase("tr");
  for (const [stems, icon] of RULES) {
    if (stems.some((s) => matches(name, s))) return icon;
  }
  return Tag;
}
