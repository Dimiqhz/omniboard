import * as z from 'zod';
import { invoiceSchema } from './invoice.js';

export const invoicePageSchema = z.strictObject({
  items: z.array(invoiceSchema),
  total: z.number().int().min(0),
  page: z.number().int().min(1),
  limit: z.number().int().min(1),
});

export type InvoicePage = z.infer<typeof invoicePageSchema>;
