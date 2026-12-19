/**
 * File issues are shown with the path and, when available, the line number.
 * Errors prevent the affected file or record from being used or overwritten.
 * Warnings inform the user while allowing the data to remain in use.
 */

export type IssueSeverity = "error" | "warning";

export interface Issue {
  severity: IssueSeverity;
  /** Path relative to the data folder, using "/" separators. */
  file: string;
  /** One-based line number, omitted for file-wide issues. */
  line?: number;
  message: string;
}

export function formatIssue(issue: Issue): string {
  const where = issue.line ? `${issue.file}, ${issue.line}. satır` : issue.file;
  return `${where}: ${issue.message}`;
}

/** Collects issues for a single file. */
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
