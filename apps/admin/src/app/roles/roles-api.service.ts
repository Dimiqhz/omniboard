import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import {
  roleListSchema,
  roleNameAvailabilitySchema,
  roleSchema,
  type CreateRoleRequest,
  type Role,
  type UpdateRoleRequest,
} from '@omniboard/contracts';
import { map, type Observable } from 'rxjs';
import { API_ORIGIN } from '../auth/api-origin.token';

@Injectable({ providedIn: 'root' })
export class RolesApi {
  private readonly http = inject(HttpClient);
  private readonly apiOrigin = inject(API_ORIGIN);

  list(organizationId: string): Observable<readonly Role[]> {
    return this.http
      .get<unknown>(this.rolesUrl(organizationId))
      .pipe(map((body) => roleListSchema.parse(body).items));
  }

  create(organizationId: string, request: CreateRoleRequest): Observable<Role> {
    return this.http
      .post<unknown>(this.rolesUrl(organizationId), request)
      .pipe(map((body) => roleSchema.parse(body)));
  }

  update(organizationId: string, roleId: string, request: UpdateRoleRequest): Observable<Role> {
    return this.http
      .patch<unknown>(`${this.rolesUrl(organizationId)}/${encodeURIComponent(roleId)}`, request)
      .pipe(map((body) => roleSchema.parse(body)));
  }

  delete(organizationId: string, roleId: string): Observable<void> {
    return this.http
      .delete(`${this.rolesUrl(organizationId)}/${encodeURIComponent(roleId)}`)
      .pipe(map(() => undefined));
  }

  isNameAvailable(
    organizationId: string,
    name: string,
    exceptRoleId: string | undefined,
  ): Observable<boolean> {
    let params = new HttpParams().set('name', name);
    if (exceptRoleId !== undefined) params = params.set('exceptRoleId', exceptRoleId);
    return this.http
      .get<unknown>(`${this.rolesUrl(organizationId)}/name-available`, { params })
      .pipe(map((body) => roleNameAvailabilitySchema.parse(body).isAvailable));
  }

  private rolesUrl(organizationId: string): string {
    return `${this.apiOrigin}/organizations/${encodeURIComponent(organizationId)}/roles`;
  }
}
