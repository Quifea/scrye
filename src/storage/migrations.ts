/**
 * Şema göçleri. Her göç bir sürümden bir sonrakine, dosya metinleri üzerinde çalışan saf bir
 * fonksiyondur. Şu an şema 1, göç yok; düzen ve testleri hazır.
 *
 * Kurallar:
 *  - Göç yalnız tanıdığı alanları değiştirir; bilinmeyen alanlar olduğu gibi kalır.
 *  - Okuyamadığı (bozuk) dosyayı değiştirmez; kullanıcı onu sonra düzeltir.
 *  - Değişen her dosyanın eski hâli `.scrye/yedek/surum-<eski>/` altına kopyalanır.
 *  - Klasör daha yeni bir sürümdeyse göç yapılmaz, klasör salt okunur açılır.
 */
import { SCHEMA_VERSION } from "./schema";

export type FileSet = Map<string, string>;

export interface Migration {
  from: number;
  to: number;
  description: string;
  /** Dosyaları değiştirir; silinecek dosya için değer null. */
  apply(files: ReadonlyMap<string, string>): Map<string, string | null>;
}

export const MIGRATIONS: readonly Migration[] = [];

export interface MigrationPlan {
  steps: Migration[];
  /** Göçten sonra yazılacak/silinecek dosyalar. */
  changes: Map<string, string | null>;
}

/** `from` sürümünden `to` sürümüne göçü planlar; zincirde boşluk varsa hata. */
export function planMigration(
  files: FileSet,
  from: number,
  to: number = SCHEMA_VERSION,
  migrations: readonly Migration[] = MIGRATIONS,
): MigrationPlan {
  if (from > to) throw new Error(`Sürüm ${from}, hedef ${to}'dan yeni; geriye göç yok`);
  const steps: Migration[] = [];
  const current = new Map(files);
  const changes = new Map<string, string | null>();
  for (let v = from; v < to;) {
    const step = migrations.find((m) => m.from === v);
    if (!step || step.to <= v) throw new Error(`Sürüm ${v} için göç tanımlı değil`);
    for (const [path, content] of step.apply(current)) {
      changes.set(path, content);
      if (content === null) current.delete(path);
      else current.set(path, content);
    }
    steps.push(step);
    v = step.to;
  }
  return { steps, changes };
}

export function backupPath(path: string, fromVersion: number): string {
  return `.scrye/yedek/surum-${fromVersion}/${path}`;
}
