import * as z from 'zod';

export const INVOICE_LIST_DEFAULT_LIMIT = 25;
export const INVOICE_LIST_MAX_LIMIT = 100;
export const INVOICE_LIST_MAX_PAGE = 10_000;

export const invoiceListQuerySchema = z.strictObject({
  page: z.coerce.number().int().min(1).max(INVOICE_LIST_MAX_PAGE).default(1),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(INVOICE_LIST_MAX_LIMIT)
    .default(INVOICE_LIST_DEFAULT_LIMIT),
});

export type InvoiceListQuery = z.infer<typeof invoiceListQuerySchema>;
