/**
 * Each migration is a pure function that transforms file text from one schema version to the next.
 *
 * Migrations preserve unknown fields and leave unreadable files untouched. Before a changed file
 * is written, the original is copied to `.scrye/yedek/surum-<old>/`. Folders with newer schemas
 * open read-only and are never migrated.
 */
import { SCHEMA_VERSION } from "./schema";

export type FileSet = Map<string, string>;

export interface Migration {
  from: number;
  to: number;
  description: string;
  /** Maps changed paths to new text, or null for deletion. */
  apply(files: ReadonlyMap<string, string>): Map<string, string | null>;
}

export const MIGRATIONS: readonly Migration[] = [];

export interface MigrationPlan {
  steps: Migration[];
  /** Files to write or delete after migration. */
  changes: Map<string, string | null>;
}

/** Plans the migration from `from` to `to` and throws if the chain has a gap. */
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
