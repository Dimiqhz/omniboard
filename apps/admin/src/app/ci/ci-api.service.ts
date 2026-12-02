import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import {
  ciConnectionSchema,
  pipelinesResponseSchema,
  type CiConnection,
  type PipelinesResponse,
  type PutCiConnectionRequest,
} from '@omniboard/contracts';
import { catchError, map, of, throwError, type Observable } from 'rxjs';
import { parseProjectOptions, type ProjectOption } from '../analytics/project-option';
import { API_ORIGIN } from '../auth/api-origin.token';

const STATUS_NOT_FOUND = 404;

@Injectable({ providedIn: 'root' })
export class CiApi {
  private readonly http = inject(HttpClient);
  private readonly apiOrigin = inject(API_ORIGIN);

  projects(organizationId: string): Observable<readonly ProjectOption[]> {
    return this.http
      .get<unknown>(`${this.apiOrigin}/projects`)
      .pipe(map((body) => parseProjectOptions(body, organizationId)));
  }

  /** The project's connected repository, or `null` if none is connected (404). */
  connection(projectId: string): Observable<CiConnection | null> {
    return this.http.get<unknown>(this.connectionUrl(projectId)).pipe(
      map((body) => ciConnectionSchema.parse(body)),
      catchError((error: unknown) =>
        error instanceof HttpErrorResponse && error.status === STATUS_NOT_FOUND
          ? of(null)
          : throwError(() => error),
      ),
    );
  }

  /**
   * Connects a repository or replaces the connected one. No token is sent; it is configured in the
   * API environment.
   */
  connect(projectId: string, request: PutCiConnectionRequest): Observable<CiConnection> {
    return this.http
      .put<unknown>(this.connectionUrl(projectId), request)
      .pipe(map((body) => ciConnectionSchema.parse(body)));
  }

  pipelines(projectId: string): Observable<PipelinesResponse> {
    return this.http
      .get<unknown>(`${this.projectUrl(projectId)}/pipelines`)
      .pipe(map((body) => pipelinesResponseSchema.parse(body)));
  }

  private connectionUrl(projectId: string): string {
    return `${this.projectUrl(projectId)}/ci-connection`;
  }

  private projectUrl(projectId: string): string {
    return `${this.apiOrigin}/projects/${encodeURIComponent(projectId)}`;
  }
}
