import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import {
  createdInvitationSchema,
  invitationListSchema,
  type CreateInvitationRequest,
  type CreatedInvitation,
  type Invitation,
} from '@omniboard/contracts';
import { map, type Observable } from 'rxjs';
import { API_ORIGIN } from '../auth/api-origin.token';

@Injectable({ providedIn: 'root' })
export class InvitationsApi {
  private readonly http = inject(HttpClient);
  private readonly apiOrigin = inject(API_ORIGIN);

  list(organizationId: string): Observable<readonly Invitation[]> {
    return this.http
      .get<unknown>(this.invitationsUrl(organizationId))
      .pipe(map((body) => invitationListSchema.parse(body).items));
  }

  create(organizationId: string, request: CreateInvitationRequest): Observable<CreatedInvitation> {
    return this.http
      .post<unknown>(this.invitationsUrl(organizationId), request)
      .pipe(map((body) => createdInvitationSchema.parse(body)));
  }

  revoke(organizationId: string, invitationId: string): Observable<void> {
    return this.http
      .delete(`${this.invitationsUrl(organizationId)}/${encodeURIComponent(invitationId)}`)
      .pipe(map(() => undefined));
  }

  private invitationsUrl(organizationId: string): string {
    return `${this.apiOrigin}/organizations/${encodeURIComponent(organizationId)}/invitations`;
  }
}
