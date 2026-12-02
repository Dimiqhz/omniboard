import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import {
  billingOverviewSchema,
  invoicePageSchema,
  planChangeResultSchema,
  planQuoteSchema,
  type BillingOverview,
  type InvoicePage,
  type PlanChangeRequest,
  type PlanChangeResult,
  type PlanQuote,
  type PlanQuoteQuery,
} from '@omniboard/contracts';
import { map, type Observable } from 'rxjs';
import { API_ORIGIN } from '../auth/api-origin.token';

@Injectable({ providedIn: 'root' })
export class BillingApi {
  private readonly http = inject(HttpClient);
  private readonly apiOrigin = inject(API_ORIGIN);

  overview(organizationId: string): Observable<BillingOverview> {
    return this.http
      .get<unknown>(this.billingUrl(organizationId))
      .pipe(map((body) => billingOverviewSchema.parse(body)));
  }

  quote(organizationId: string, query: PlanQuoteQuery): Observable<PlanQuote> {
    const params = new HttpParams().set('plan', query.plan).set('seats', query.seats);
    return this.http
      .get<unknown>(`${this.billingUrl(organizationId)}/quote`, { params })
      .pipe(map((body) => planQuoteSchema.parse(body)));
  }

  changePlan(organizationId: string, request: PlanChangeRequest): Observable<PlanChangeResult> {
    return this.http
      .post<unknown>(`${this.billingUrl(organizationId)}/plan-change`, request)
      .pipe(map((body) => planChangeResultSchema.parse(body)));
  }

  invoices(organizationId: string, page: number, limit: number): Observable<InvoicePage> {
    const params = new HttpParams().set('page', page).set('limit', limit);
    return this.http
      .get<unknown>(`${this.billingUrl(organizationId)}/invoices`, { params })
      .pipe(map((body) => invoicePageSchema.parse(body)));
  }

  private billingUrl(organizationId: string): string {
    return `${this.apiOrigin}/organizations/${encodeURIComponent(organizationId)}/billing`;
  }
}
