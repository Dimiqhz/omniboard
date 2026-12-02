const KOPECKS_PER_RUBLE = 100;

const rublesFormat = new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB' });

/** Formats an integer amount in kopecks as rubles, e.g. `1 290,00 ₽`. */
export function formatRubles(kopecks: number): string {
  return rublesFormat.format(kopecks / KOPECKS_PER_RUBLE);
}
