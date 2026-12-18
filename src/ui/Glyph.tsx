/**
 * Seçilebilir simgelerin çizimi: hazır ikon adı → lucide ikonu, emoji olduğu gibi. Liste veri
 * dosyasındaki adlarla birebir (`storage/vocabulary.ts` `ICON_VALUES`); eksik ad derlemede
 * yakalanır.
 */
import {
  ArrowDownLeft,
  Baby,
  Banknote,
  BookOpen,
  Briefcase,
  Bus,
  Car,
  CircleEllipsis,
  Clapperboard,
  Coffee,
  CreditCard,
  Droplet,
  Dumbbell,
  Flame,
  Fuel,
  Gamepad2,
  Gift,
  GraduationCap,
  HandCoins,
  HandHeart,
  HeartPulse,
  House,
  KeyRound,
  Landmark,
  Music,
  PawPrint,
  Percent,
  PiggyBank,
  Pill,
  Plane,
  Receipt,
  Repeat,
  Shirt,
  ShoppingCart,
  Smartphone,
  TrendingUp,
  Utensils,
  Wallet,
  Wifi,
  Wrench,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { isIconName, type IconName } from "@/storage";
import { cn } from "@/lib/utils";
import { customIconSvg } from "./customIcons";

export const GLYPHS: Record<IconName, LucideIcon> = {
  groceries: ShoppingCart,
  home: House,
  rent: KeyRound,
  bill: Receipt,
  power: Zap,
  water: Droplet,
  gas: Flame,
  internet: Wifi,
  phone: Smartphone,
  transport: Bus,
  car: Car,
  fuel: Fuel,
  travel: Plane,
  salary: Briefcase,
  income: ArrowDownLeft,
  savings: PiggyBank,
  investment: TrendingUp,
  bank: Landmark,
  card: CreditCard,
  cash: Banknote,
  wallet: Wallet,
  loan: HandCoins,
  tax: Percent,
  subscription: Repeat,
  food: Utensils,
  coffee: Coffee,
  health: HeartPulse,
  pharmacy: Pill,
  sport: Dumbbell,
  education: GraduationCap,
  book: BookOpen,
  entertainment: Clapperboard,
  music: Music,
  game: Gamepad2,
  clothing: Shirt,
  gift: Gift,
  donation: HandHeart,
  pet: PawPrint,
  child: Baby,
  repair: Wrench,
  other: CircleEllipsis,
};

/**
 * Simge: seçilmişse emoji ya da hazır ikon, değilse `fallback` (otomatik simge). `size` piksel;
 * emoji aynı kareye ortalanır, ikon çizgisi `currentColor`.
 */
export function Glyph({
  icon,
  fallback,
  size,
  strokeWidth = 2,
  className,
}: {
  icon: string | undefined;
  fallback: LucideIcon;
  size: number;
  strokeWidth?: number;
  className?: string;
}) {
  if (icon?.startsWith("@")) {
    const svg = customIconSvg(icon);
    if (svg) {
      return (
        <span
          className={cn("grid shrink-0 place-items-center [&>svg]:size-full", className)}
          style={{ width: size, height: size }}
          // Metin iconSvg.ts beyaz listesinden yeniden kuruldu: yalnız çizim öğeleri ve sayılar.
          dangerouslySetInnerHTML={{ __html: svg }}
        />
      );
    }
    const Fallback = fallback;
    return <Fallback size={size} strokeWidth={strokeWidth} className={cn("shrink-0", className)} />;
  }
  if (icon !== undefined && !isIconName(icon)) {
    return (
      <span
        className={cn("grid shrink-0 place-items-center leading-none select-none", className)}
        style={{ width: size, height: size, fontSize: Math.round(size * 0.95) }}
      >
        {icon}
      </span>
    );
  }
  const Icon = icon !== undefined ? GLYPHS[icon] : fallback;
  return <Icon size={size} strokeWidth={strokeWidth} className={cn("shrink-0", className)} />;
}
