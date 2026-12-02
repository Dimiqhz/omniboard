import * as z from 'zod';
import { billingPlanSchema } from './billing-plan.js';

export const INVOICE_STATUSES = ['paid_demo'] as const;

export const invoiceSchema = z.strictObject({
  id: z.uuid(),
  number: z.string().min(1),
  plan: billingPlanSchema,
  seats: z.number().int().min(1),
  amountKopecks: z.number().int().min(0),
  periodStart: z.iso.datetime(),
  periodEnd: z.iso.datetime(),
  status: z.enum(INVOICE_STATUSES),
  issuedAt: z.iso.datetime(),
});

export type Invoice = z.infer<typeof invoiceSchema>;
