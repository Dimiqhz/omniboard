import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import {
  projectListResponseSchema,
  projectSummarySchema,
  type CreateProjectRequest,
  type ProjectSummary,
} from '@omniboard/contracts';
import { map, type Observable } from 'rxjs';
import { API_ORIGIN } from '../auth/api-origin.token';

@Injectable({ providedIn: 'root' })
export class ProjectsApi {
  private readonly http = inject(HttpClient);
  private readonly apiOrigin = inject(API_ORIGIN);

  list(organizationId: string): Observable<readonly ProjectSummary[]> {
    return this.http
      .get<unknown>(`${this.apiOrigin}/projects`)
      .pipe(
        map((body) =>
          projectListResponseSchema
            .parse(body)
            .items.filter((project) => project.organizationId === organizationId),
        ),
      );
  }

  create(request: CreateProjectRequest): Observable<ProjectSummary> {
    return this.http
      .post<unknown>(`${this.apiOrigin}/projects`, request)
      .pipe(map((body) => projectSummarySchema.parse(body)));
  }
}
