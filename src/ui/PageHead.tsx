/**
 * Sayfa başlığı: Defter, Takvim, Düzenli ve Ayarlar aynı boyda, aynı taban çizgisinde açılır.
 * Kapsayıcı `PAGE_PAD` ile aynı iç boşluğu alır; başlık sol kenara, düğmeler sağa yaslanır.
 *
 * Ayrı dosyada durur: açılış ekranındaki Defter de kullanabilsin diye, liste sayfalarının
 * (Views) parçasını ilk yüklemeye çekmeden. `Views.tsx` aynı bileşeni yeniden dışa verir.
 */
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Sayfa kapsayıcısının iç boşluğu; her sayfada aynı. */
export const PAGE_PAD = "px-8 pt-7 pb-12";

export function PageHead({
  title,
  children,
  lead,
  titleTestId,
  className,
}: {
  title: ReactNode;
  /** Sağa yaslanan düğmeler. */
  children?: ReactNode;
  /** Başlığın hemen yanında duran öğe (Takvim'de ay okları). */
  lead?: ReactNode;
  titleTestId?: string;
  /** Alt boşluğu değiştirmek için (varsayılan `mb-6`). */
  className?: string;
}) {
  return (
    <div className={cn("mb-6 flex flex-wrap items-baseline gap-x-4 gap-y-3", className)}>
      <h1 className="font-display text-[44px] leading-none font-medium" data-testid={titleTestId}>
        {title}
      </h1>
      {lead}
      {children && (
        <div className="flex flex-1 flex-wrap items-center justify-end gap-2">{children}</div>
      )}
    </div>
  );
}
