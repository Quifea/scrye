/**
 * Kategori adından simge (Defter > Hareketler, Kategoriler). Kategori adı veridir, serbest
 * yazılır: Türkçe ve İngilizce hazır adlar ile sık kullanılan kelimeler tanınır; tanınmayan ad
 * nötr etiket simgesini alır. Eşleşme küçük harfle ve kelime başıyla yapılır ("Market alışverişi"
 * → Market). React bilmez; testleri categoryIcon.test.ts.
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

/** Kelime kökü → simge. İlk eşleşen kazanır; daha özel kökler önce. */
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

/** Ad kelimelerinden biri kökle başlıyor mu ("yeme-içme" → "yeme", "içme"). */
function matches(name: string, stem: string): boolean {
  // Sondaki boşluk tam kelime ister ("su " yalnız "su"yu tutar, "sushi"yi değil).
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
