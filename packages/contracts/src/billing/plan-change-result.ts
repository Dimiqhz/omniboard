import * as z from 'zod';
import { billingOverviewSchema } from './billing-overview.js';
import { invoiceSchema } from './invoice.js';

export const planChangeResultSchema = z.strictObject({
  billing: billingOverviewSchema,
  invoice: invoiceSchema,
});

export type PlanChangeResult = z.infer<typeof planChangeResultSchema>;
