const INVOICE_NUMBER_PREFIX = 'DEMO-';
const INVOICE_NUMBER_DIGITS = 6;

/** Formats the number of an organization's n-th invoice, counting from 1, such as `DEMO-000001`. */
export function formatInvoiceNumber(sequence: number): string {
  return `${INVOICE_NUMBER_PREFIX}${String(sequence).padStart(INVOICE_NUMBER_DIGITS, '0')}`;
}
