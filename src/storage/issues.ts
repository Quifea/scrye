/**
 * Dosya sorunları: kullanıcıya "kurallar/kira.md, 4. satır: ..." biçiminde gösterilir.
 * error → dosya (ya da içindeki kayıt) kullanılmaz ve üstüne yazılmaz.
 * warning → dosya kullanılır; kullanıcı bilgilendirilir (ör. bilinmeyen alan korundu).
 */

export type IssueSeverity = "error" | "warning";

export interface Issue {
  severity: IssueSeverity;
  /** Veri klasörüne göre yol, "/" ayırıcılı. */
  file: string;
  /** 1'den başlar; dosya genelindeki sorunlarda yok. */
  line?: number;
  message: string;
}

export function formatIssue(issue: Issue): string {
  const where = issue.line ? `${issue.file}, ${issue.line}. satır` : issue.file;
  return `${where}: ${issue.message}`;
}

/** Bir dosyaya bağlı sorun toplayıcı. */
export class IssueList {
  readonly items: Issue[] = [];

  constructor(readonly file: string) {}

  error(message: string, line?: number): void {
    this.items.push({ severity: "error", file: this.file, line, message });
  }

  warning(message: string, line?: number): void {
    this.items.push({ severity: "warning", file: this.file, line, message });
  }

  get hasErrors(): boolean {
    return this.items.some((i) => i.severity === "error");
  }
}
