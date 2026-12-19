/**
 * Keep digits, periods, and commas. When negative values are allowed, preserve a single leading
 * minus sign.
 */
export function filterAmountInput(text: string, opts?: { negative?: boolean }): string {
  const sign = opts?.negative && /^\s*[-−]/.test(text) ? "-" : "";
  return sign + text.replace(/[^0-9.,]/g, "");
}
