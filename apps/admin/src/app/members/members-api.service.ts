import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import {
  memberPageSchema,
  memberSchema,
  type Member,
  type MemberPage,
  type UpdateMemberRequest,
} from '@omniboard/contracts';
import { map, type Observable } from 'rxjs';
import { API_ORIGIN } from '../auth/api-origin.token';
import type { MembersQuery } from './members.feature';

@Injectable({ providedIn: 'root' })
export class MembersApi {
  private readonly http = inject(HttpClient);
  private readonly apiOrigin = inject(API_ORIGIN);

  list(organizationId: string, query: MembersQuery): Observable<MemberPage> {
    let params = new HttpParams()
      .set('page', query.page)
      .set('limit', query.limit)
      .set('sort', query.sort)
      .set('order', query.order);
    if (query.role !== undefined) params = params.set('role', query.role);
    if (query.q !== undefined && query.q !== '') params = params.set('q', query.q);
    return this.http
      .get<unknown>(this.membersUrl(organizationId), { params })
      .pipe(map((body) => memberPageSchema.parse(body)));
  }

  /** Number of owners in the organization; requests a one-item page and uses only `total`. */
  countOwners(organizationId: string): Observable<number> {
    const params = new HttpParams().set('role', 'owner').set('limit', 1);
    return this.http
      .get<unknown>(this.membersUrl(organizationId), { params })
      .pipe(map((body) => memberPageSchema.parse(body).total));
  }

  changeRole(
    organizationId: string,
    userId: string,
    change: UpdateMemberRequest,
  ): Observable<Member> {
    return this.http
      .patch<unknown>(`${this.membersUrl(organizationId)}/${encodeURIComponent(userId)}`, change)
      .pipe(map((body) => memberSchema.parse(body)));
  }

  private membersUrl(organizationId: string): string {
    return `${this.apiOrigin}/organizations/${encodeURIComponent(organizationId)}/members`;
  }
}
