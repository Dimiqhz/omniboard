import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { flowReportSchema, type AnalyticsFlowQuery, type FlowReport } from '@omniboard/contracts';
import { map, type Observable } from 'rxjs';
import { API_ORIGIN } from '../auth/api-origin.token';
import { ProjectsApi } from '../projects/projects-api.service';
import type { ProjectOption } from './project-option';

@Injectable({ providedIn: 'root' })
export class AnalyticsApi {
  private readonly http = inject(HttpClient);
  private readonly projectsApi = inject(ProjectsApi);
  private readonly apiOrigin = inject(API_ORIGIN);

  flow(organizationId: string, query: AnalyticsFlowQuery): Observable<FlowReport> {
    let params = new HttpParams()
      .set('projectId', query.projectId)
      .set('from', query.from)
      .set('to', query.to);
    if (query.roleId !== undefined) params = params.set('roleId', query.roleId);
    return this.http
      .get<unknown>(
        `${this.apiOrigin}/organizations/${encodeURIComponent(organizationId)}/analytics/flow`,
        { params },
      )
      .pipe(map((body) => flowReportSchema.parse(body)));
  }

  projects(organizationId: string): Observable<readonly ProjectOption[]> {
    return this.projectsApi
      .list(organizationId)
      .pipe(map((projects) => projects.map(({ id, key, name }) => ({ id, key, name }))));
  }
}
