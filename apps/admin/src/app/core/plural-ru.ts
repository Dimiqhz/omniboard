const TEN = 10;
const HUNDRED = 100;
const ELEVEN = 11;
const FOURTEEN = 14;

/** Russian plural form of a noun for a number, given as [one, few, many]. */
export function pluralRu(count: number, forms: readonly [string, string, string]): string {
  const lastTwo = Math.abs(count) % HUNDRED;
  const last = lastTwo % TEN;
  if (lastTwo >= ELEVEN && lastTwo <= FOURTEEN) return forms[2];
  if (last === 1) return forms[0];
  if (last >= 2 && last <= 4) return forms[1];
  return forms[2];
}
