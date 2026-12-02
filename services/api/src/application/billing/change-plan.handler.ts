import { Inject } from '@nestjs/common';
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs';
import type { PlanChangeResult } from '@omniboard/contracts';
import { formatInvoiceNumber } from '../../domain/billing/invoice-number.js';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import { CLOCK, type Clock } from '../clock.port.js';
import { ID_GENERATOR, type IdGenerator } from '../id-generator.port.js';
import {
  BILLING_UNIT_OF_WORK,
  type BillingUnitOfWork,
  type InvoiceRecord,
} from './billing-unit-of-work.port.js';
import { toBillingOverview } from './billing-overview.js';
import { ChangePlanCommand } from './change-plan.command.js';
import { toInvoiceDto } from './invoice-dto.js';
import { proposePlanChange } from './plan-change-proposal.js';
import { readPlanUsage } from './read-plan-usage.js';

@CommandHandler(ChangePlanCommand)
export class ChangePlanHandler implements ICommandHandler<ChangePlanCommand, PlanChangeResult> {
  constructor(
    @Inject(BILLING_UNIT_OF_WORK) private readonly unitOfWork: BillingUnitOfWork,
    @Inject(ID_GENERATOR) private readonly ids: IdGenerator,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  execute(command: ChangePlanCommand): Promise<PlanChangeResult> {
    const { organizationId, request } = command;
    const now = this.clock.now();
    return this.unitOfWork.run(async ({ organizations, usage, invoices }) => {
      const record = await organizations.lockForUpdate(organizationId);
      if (record === null) throw new NotFoundError('Organization does not exist.');
      const state = { ...record, usage: await readPlanUsage(usage, organizationId, now) };
      const { next, period, quote } = proposePlanChange(state, request, now);

      await organizations.applySubscription(organizationId, next.plan, next.seats);
      const invoice: InvoiceRecord = {
        id: this.ids.next(),
        number: formatInvoiceNumber((await invoices.count(organizationId)) + 1),
        plan: next.plan,
        seats: next.seats,
        amountKopecks: quote.amountKopecks,
        periodStart: period.start,
        periodEnd: period.end,
        status: 'paid_demo',
        issuedAt: now,
      };
      await invoices.insert(organizationId, invoice);
      const changed = { ...state, plan: next.plan, seatCount: next.seats };
      return { billing: toBillingOverview(changed, now), invoice: toInvoiceDto(invoice) };
    });
  }
}
