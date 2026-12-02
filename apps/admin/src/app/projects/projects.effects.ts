import { Injectable, inject } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { catchError, defer, exhaustMap, map, of, switchMap } from 'rxjs';
import { describeApiError } from '../core/errors/describe-api-error';
import { CurrentOrganization } from '../core/organization/current-organization.service';
import { ProjectsApi } from './projects-api.service';
import { ProjectsActions } from './projects.actions';

@Injectable()
export class ProjectsEffects {
  private readonly actions$ = inject(Actions);
  private readonly api = inject(ProjectsApi);
  private readonly organization = inject(CurrentOrganization);

  readonly load$ = createEffect(() =>
    this.actions$.pipe(
      ofType(ProjectsActions.opened),
      switchMap(() =>
        defer(() => this.api.list(this.organization.require())).pipe(
          map((projects) => ProjectsActions.loadSucceeded({ projects })),
          catchError((error: unknown) =>
            of(ProjectsActions.loadFailed({ message: describeApiError(error) })),
          ),
        ),
      ),
    ),
  );

  readonly create$ = createEffect(() =>
    this.actions$.pipe(
      ofType(ProjectsActions.createRequested),
      exhaustMap(({ name, key }) =>
        defer(() =>
          this.api.create({ name, key, organizationId: this.organization.require() }),
        ).pipe(
          map((project) => ProjectsActions.createSucceeded({ project })),
          catchError((error: unknown) =>
            of(ProjectsActions.createFailed({ message: describeApiError(error) })),
          ),
        ),
      ),
    ),
  );
}
