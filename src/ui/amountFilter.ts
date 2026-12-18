/** Tutar kutusuna yalnız rakam, nokta ve virgül girer; negative ise baştaki tek eksi kalır. */
export function filterAmountInput(text: string, opts?: { negative?: boolean }): string {
  const sign = opts?.negative && /^\s*[-−]/.test(text) ? "-" : "";
  return sign + text.replace(/[^0-9.,]/g, "");
}
