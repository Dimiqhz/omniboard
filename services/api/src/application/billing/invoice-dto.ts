import type { Invoice } from '@omniboard/contracts';
import type { InvoiceRecord } from './billing-unit-of-work.port.js';

export function toInvoiceDto(record: InvoiceRecord): Invoice {
  return {
    id: record.id,
    number: record.number,
    plan: record.plan,
    seats: record.seats,
    amountKopecks: record.amountKopecks,
    periodStart: record.periodStart.toISOString(),
    periodEnd: record.periodEnd.toISOString(),
    status: record.status,
    issuedAt: record.issuedAt.toISOString(),
  };
}
